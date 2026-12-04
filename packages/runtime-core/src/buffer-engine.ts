import type { AudioBackend, BufferEvent, DecodedMeta, EventHandle, EventState, Id, Result, Scheduler } from '@audivren/contracts';

const failure = (code: 'DISPOSED' | 'INVALID_ARGUMENT' | 'UNKNOWN_ID' | 'ASSET_NOT_READY' | 'VOICE_LIMIT' | 'BACKEND_FAILED'): Result<never> => ({ ok: false, error: { code } });
const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 0xffff_ffff;
interface Instance { event: BufferEvent; voice: Id; status: EventState; emitterId?: Id; ownerId?: Id; releaseAsset?: () => void }
export interface VoiceResourceTracker { retainVoice(asset: Id): Result<() => void> }

/** M0 single-Buffer Event semantics; no networking or host globals. */
export class BufferEngine {
  private readonly events = new Map<Id, BufferEvent>();
  private readonly buses = new Set<Id>();
  private readonly assets = new Map<Id, DecodedMeta>();
  private readonly instances = new Map<Id, Instance>();
  private readonly voiceInstances = new Map<Id, Id>();
  private readonly lastPost = new Map<Id, number>();
  private nextInstance = 0;
  private nextVoice = 0;
  private disposed = false;
  private readonly unsubscribe: () => void;
  private readonly pendingEnds = new Map<Id, () => void>();
  private disposal: Promise<Result<void>> | undefined;

  constructor(private readonly backend: AudioBackend, scheduler: Scheduler, private readonly ownsBackend = true, private readonly resources?: VoiceResourceTracker) {
    this.unsubscribe = backend.onEnded((voice) => {
      if (this.disposed || !this.voiceInstances.has(voice) || this.pendingEnds.has(voice)) return;
      const cancel = scheduler.wakeAfter(0, () => {
        this.pendingEnds.delete(voice);
        if (this.disposed) return;
        const id = this.voiceInstances.get(voice);
        if (id !== undefined) this.finish(id);
      });
      this.pendingEnds.set(voice, cancel);
    });
  }
  registerBus(id: Id): Result<void> {
    if (this.disposed) return failure('DISPOSED');
    if (!validId(id) || this.assets.has(id) || this.events.has(id) || this.buses.has(id)) return failure('INVALID_ARGUMENT');
    this.buses.add(id); return { ok: true, value: undefined };
  }
  registerAsset(id: Id, meta: DecodedMeta): Result<void> {
    if (this.disposed) return failure('DISPOSED');
    if (this.buses.has(id) || this.events.has(id) || [...this.instances.values()].some((i) => i.event.assetId === id)) return failure('INVALID_ARGUMENT');
    if (!validId(id) || !Number.isSafeInteger(meta.frames) || meta.frames <= 0 || !Number.isInteger(meta.channels) || meta.channels < 1 || meta.channels > 32 || !Number.isFinite(meta.sampleRateHz) || meta.sampleRateHz <= 0 || meta.pcmBytes !== meta.frames * meta.channels * 4) return failure('INVALID_ARGUMENT');
    this.assets.set(id, { ...meta }); return { ok: true, value: undefined };
  }
  unregisterAsset(id: Id): Result<void> {
    if ([...this.instances.values()].some((i) => i.event.assetId === id)) return failure('INVALID_ARGUMENT');
    this.assets.delete(id); return { ok: true, value: undefined };
  }
  defineEvent(event: BufferEvent): Result<void> {
    if (this.disposed) return failure('DISPOSED');
    if (!this.buses.has(event.busId)) return failure('UNKNOWN_ID');
    if (this.buses.has(event.id) || this.assets.has(event.id) || event.id === event.assetId || this.buses.has(event.assetId)) return failure('INVALID_ARGUMENT');
    if (![event.id, event.assetId, event.busId].every(validId) || !Number.isFinite(event.gainDb) || event.gainDb < -120 || event.gainDb > 24 || !Number.isFinite(event.rate) || event.rate <= 0 || event.rate > 16 || !Number.isInteger(event.priority) || event.priority < 0 || event.priority > 100 || !Number.isInteger(event.maxInstances) || event.maxInstances < 1 || !Number.isFinite(event.cooldownMs) || event.cooldownMs < 0 || (event.loop && (!Number.isFinite(event.loop.startSec) || !Number.isFinite(event.loop.endSec) || event.loop.startSec < 0 || event.loop.startSec >= event.loop.endSec))) return failure('INVALID_ARGUMENT');
    if ([...this.instances.values()].some((i) => i.event.id === event.id)) return failure('INVALID_ARGUMENT');
    this.events.set(event.id, { ...event, ...(event.loop ? { loop: { ...event.loop } } : {}) });
    return { ok: true, value: undefined };
  }
  postEvent(id: Id, options: { emitterId?: Id; ownerId?: Id } = {}): Result<EventHandle> {
    if (this.disposed) return failure('DISPOSED');
    if (options.emitterId !== undefined && (!validId(options.emitterId) || !this.backend.spatialControl)) return failure('INVALID_ARGUMENT');
    const event = this.events.get(id);
    if (!event) return failure('UNKNOWN_ID');
    const meta = this.assets.get(event.assetId);
    if (!meta) return failure('ASSET_NOT_READY');
    if (event.loop && event.loop.endSec > meta.frames / meta.sampleRateHz) return failure('INVALID_ARGUMENT');
    const now = this.backend.clock.nowSec();
    const active = [...this.instances.values()].filter((i) => i.event.id === id).length;
    if (active >= event.maxInstances || this.instances.size >= this.backend.capabilities.maxVoices || now - (this.lastPost.get(id) ?? -Infinity) < event.cooldownMs / 1000 || this.nextVoice >= 0xffff_ffff || this.nextInstance >= 0xffff_ffff) return failure('VOICE_LIMIT');
    const voice = ++this.nextVoice;
    const instance: Instance = { event, voice, status: 'Created', ...options };
    if (this.resources) { const lease = this.resources.retainVoice(event.assetId); if (!lease.ok) return lease; instance.releaseAsset = lease.value; }
    const started = this.start(voice, event, now, options.emitterId);
    if (!started.ok) { instance.releaseAsset?.(); return started; }
    const instanceId = ++this.nextInstance;
    instance.status = 'Playing'; this.instances.set(instanceId, instance); this.voiceInstances.set(voice, instanceId); this.lastPost.set(id, now);
    return { ok: true, value: { id: instanceId, state: () => instance.status, stop: (fadeMs = 20) => this.stop(instance, fadeMs) } };
  }
  stopEmitter(id: Id): void { for (const instance of this.instances.values()) if (instance.emitterId === id) this.stop(instance, 0); }
  stopOwner(id: Id, fadeMs = 0): void { for (const instance of this.instances.values()) if (instance.ownerId === id) this.stop(instance, fadeMs); }
  ownerInstances(id: Id): number { let n = 0; for (const i of this.instances.values()) if (i.ownerId === id) n++; return n; }
  private start(voice: Id, event: BufferEvent, atSec: number, emitterId?: Id): Result<void> {
    try { return this.backend.start(voice, { assetId: event.assetId, busId: event.busId, atSec, offsetSec: 0, gainDb: event.gainDb, rate: event.rate, ...(emitterId !== undefined ? { emitterId } : {}), ...(event.loop ? { loop: event.loop } : {}) }); }
    catch { return failure('BACKEND_FAILED'); }
  }
  private stop(instance: Instance, fadeMs: number): Result<void> {
    if (!Number.isFinite(fadeMs) || fadeMs < 0 || fadeMs > 60000) return failure('INVALID_ARGUMENT');
    if (instance.status === 'Ended' || instance.status === 'Cancelled' || instance.status === 'Failed' || instance.status === 'Stopping') return { ok: true, value: undefined };
    if (this.disposed) return failure('DISPOSED');
    try { this.backend.stop(instance.voice, this.backend.clock.nowSec(), fadeMs); instance.status = 'Stopping'; }
    catch { instance.status = 'Failed'; return failure('BACKEND_FAILED'); }
    return { ok: true, value: undefined };
  }
  private finish(id: Id, state: EventState = 'Ended'): void {
    const instance = this.instances.get(id); if (!instance) return;
    if (!['Failed', 'Cancelled', 'Ended'].includes(instance.status)) instance.status = state;
    this.voiceInstances.delete(instance.voice); this.instances.delete(id);
    instance.releaseAsset?.();
  }
  inspect(): { instances: number; assets: number; pendingNotifications: number } {
    return { instances: this.instances.size, assets: this.assets.size, pendingNotifications: this.pendingEnds.size };
  }
  dispose(): Promise<Result<void>> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    this.disposal = Promise.resolve().then(async () => {
      let failed = false;
      try { this.unsubscribe(); } catch { failed = true; }
      for (const cancel of this.pendingEnds.values()) { try { cancel(); } catch { failed = true; } }
      this.pendingEnds.clear();
      for (const [id, instance] of this.instances) {
        try { this.backend.stop(instance.voice, this.backend.clock.nowSec(), 0); } catch { failed = true; }
        this.finish(id, 'Cancelled');
      }
      this.assets.clear(); this.events.clear(); this.buses.clear(); this.lastPost.clear();
      if (this.ownsBackend) { try { await this.backend.dispose(); } catch { failed = true; } }
      return failed ? failure('BACKEND_FAILED') : { ok: true as const, value: undefined };
    });
    return this.disposal;
  }
}
