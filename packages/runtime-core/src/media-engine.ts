import type { AudioError, Clock, EventState, Id, MediaBackend, MusicHandle, Result, Scheduler, StandardEventHandle, StandardPostOptions } from '@audivren/contracts';
import type { RuntimeEvent, RuntimeProgram } from './program.js';
import type { MediaResources } from './media-resources.js';
import type { ParameterStore } from './parameters.js';
const good = (): Result<void> => ({ ok: true, value: undefined });
const fail = (code: AudioError['code']): Result<never> => ({ ok: false, error: { code } });
interface Instance { id: Id; assetId: Id; event: RuntimeEvent; handle: MusicHandle; loop: boolean; status: EventState; operation: number; release(): void; ownerId?: Id; emitterId?: Id; error?: AudioError; lastGain?: number; lastParams?: Map<Id, number | string> }
/** Optional ordinary BGM executor; Buffer actions remain in EventEngine. */
export class MediaEventEngine {
  private readonly events = new Map<Id, { event: RuntimeEvent; assetId: Id; soundId: Id; loop: boolean; fadeInMs: number; busId: Id; unwired: boolean }>();
  private readonly instances = new Map<Id, Instance>();
  private readonly lastPost = new Map<Id, number>();
  private readonly tasks = new Set<Promise<void>>();
  private readonly notifications = new Map<() => void, () => void>();
  private readonly errors: { instanceId: Id; eventId: Id; error: AudioError }[] = [];
  private readonly offState: () => void;
  private timer: (() => void) | undefined;
  private disposed = false;
  private disposal: Promise<Result<void>> | undefined;
  constructor(private readonly program: RuntimeProgram, private readonly backend: MediaBackend, private readonly resources: MediaResources, private readonly parameters: ParameterStore, private readonly clock: Clock, private readonly scheduler: Scheduler, private readonly allocate: () => Id, private readonly setParameter: (id: Id, value: number | string, instance: Id, kind: 'rtpc' | 'switch') => Result<void>) {
    if (!backend.onMusicState || !backend.setMusicGain) throw new TypeError('Media state/gain control required');
    for (const event of program.events.values()) { const action = event.actions[0]; if (action?.op !== 'play') continue; const s = program.sounds.get(action.soundId); if (s?.type === 'single' && program.assets.get(s.assetId)?.playbackMode === 'media') this.events.set(event.id, { event, assetId: s.assetId, soundId: s.id, loop: action.loop ?? false, fadeInMs: action.fadeInMs ?? 50, busId: s.busId ?? event.busId, unwired: Boolean(action.unwired) }); }
    this.offState = backend.onMusicState((handle, state, error) => {
      for (const i of this.instances.values()) if (i.handle.id === handle.id && i.handle.generation === handle.generation) {
        if (state === 'Stopped' && i.status !== 'Paused') this.finish(i);
        else if (state === 'Failed' || state === 'Released') { this.backend.releaseMusic(i.handle); this.finish(i, error ?? { code: 'MEDIA_NOT_READY' }); }
      }
    });
  }
  hasEvent(id: Id): boolean { return this.events.has(id); }
  hasInstance(id: Id): boolean { return this.instances.has(id); }
  private values(i: Instance, commit = false) {
    const definition = this.events.get(i.event.id)!, sound = this.program.sounds.get(definition.soundId)!, asset = this.program.assets.get(i.assetId)!;
    const prev = i.lastParams, next = commit ? new Map<Id, number | string>() : undefined;
    let gain = (asset.trimDb ?? 0) + sound.gainDb + (i.event.gainDb ?? 0), smoothing = 0;
    for (const binding of [...(sound.bindings ?? []), ...(i.event.bindings ?? [])]) {
      if (binding.target !== 'gain') throw new TypeError('Media only supports gain bindings');
      const scope = { instanceId: i.id, ...(i.emitterId === undefined ? {} : { emitterId: i.emitterId }) };
      const cur = this.parameters.value(binding.parameterId, scope);
      gain += this.parameters.curve(binding.parameterId, scope);
      if (!prev || prev.get(binding.parameterId) !== cur) smoothing = Math.max(smoothing, this.parameters.definitions.get(binding.parameterId)!.smoothingMs);
      next?.set(binding.parameterId, cur);
    }
    for (const o of sound.stateOffsets ?? []) {
      const p = this.parameters.definitions.get(o.parameterId), cur = this.parameters.value(o.parameterId);
      if (p && (!prev || prev.get(o.parameterId) !== cur) && p.smoothingMs > smoothing) smoothing = p.smoothingMs;
      if (cur === o.value) gain += o.gainDb;
      next?.set(o.parameterId, cur);
    }
    if (!Number.isFinite(gain) || gain < -2400 || gain > 720) throw new RangeError('Media gain range');
    if (next) i.lastParams = next;
    return { gain, smoothing };
  }
  validateParameters(): Result<void> { try { for (const i of this.instances.values()) this.values(i); return good(); } catch { return fail('INVALID_ARGUMENT'); } }
  postEvent(id: Id, options: StandardPostOptions & { ownerId?: Id } = {}): Result<StandardEventHandle> {
    if ([options.ownerId, options.emitterId].some((v) => v !== undefined && (!Number.isInteger(v) || v < 1 || v > 0xffff_ffff))) return fail('INVALID_ARGUMENT');
    if (this.disposed || this.clock.state() === 'closed') return fail('DISPOSED'); if (this.clock.state() !== 'running') return fail('AUDIO_LOCKED');
    const definition = this.events.get(id); if (!definition) return fail('UNKNOWN_ID');
    if (definition.unwired) { const instanceId = this.allocate(); if (!Number.isInteger(instanceId) || instanceId < 1 || instanceId > 0xffff_ffff) return fail('VOICE_LIMIT'); return { ok: true, value: { id: instanceId, state: () => 'Ended', error: () => undefined, stop: () => good(), pause: () => fail('INSTANCE_ENDED'), resume: () => fail('INSTANCE_ENDED'), setRTPC: () => fail('INSTANCE_ENDED'), setSwitch: () => fail('INSTANCE_ENDED') } }; }
    if (this.instances.size || this.clock.nowSec() - (this.lastPost.get(id) ?? -Infinity) < definition.event.cooldownMs / 1000) return fail('VOICE_LIMIT');
    const handle = this.resources.ready(definition.assetId); if (!handle) return fail('MEDIA_NOT_READY');
    const instanceId = this.allocate(); if (!Number.isInteger(instanceId) || instanceId < 1 || instanceId > 0xffff_ffff) return fail('VOICE_LIMIT');
    const i: Instance = { id: instanceId, event: definition.event, assetId: definition.assetId, handle, loop: definition.loop, status: 'Created', operation: 0, release: () => {}, ...(options.ownerId === undefined ? {} : { ownerId: options.ownerId }), ...(options.emitterId === undefined ? {} : { emitterId: options.emitterId }) };
    try {
      for (const [kind, values] of [['rtpc', options.rtpc], ['switch', options.switches]] as const) for (const [key, value] of Object.entries(values ?? {})) { const parameter = Number(key); if (this.parameters.definitions.get(parameter)?.type !== kind) { this.parameters.clearInstance(i.id); return fail('INVALID_ARGUMENT'); } const assigned = this.parameters.set(parameter, value, { instanceId: i.id }); if (!assigned.ok) { this.parameters.clearInstance(i.id); return assigned; } }
      this.values(i); const retained = this.resources.retainVoice(i.assetId); if (!retained.ok) { this.parameters.clearInstance(i.id); return retained; } i.release = retained.value;
      this.instances.set(i.id, i); this.start(i); this.lastPost.set(id, this.clock.nowSec());
      return { ok: true, value: { id: i.id, state: () => i.status, error: () => i.error, stop: (ms = 100) => this.stop(i, ms), pause: () => this.pause(i), resume: () => this.resume(i), setRTPC: (id, value) => this.setParameter(id, value, i.id, 'rtpc'), setSwitch: (id, value) => this.setParameter(id, value, i.id, 'switch') } };
    } catch { this.parameters.clearInstance(i.id); if (this.instances.has(i.id)) { this.backend.releaseMusic(i.handle); this.finish(i, { code: 'BACKEND_FAILED' }); } return fail('BACKEND_FAILED'); }
  }
  private track(promise: Promise<void>): void { this.tasks.add(promise); void promise.finally(() => this.tasks.delete(promise)); }
  private deliver(callback: () => void): Promise<void> {
    if (this.disposed) return Promise.resolve();
    return new Promise((resolve) => { const cancel = this.scheduler.wakeAfter(0, () => { this.notifications.delete(cancel); callback(); resolve(); }); this.notifications.set(cancel, resolve); });
  }
  private start(i: Instance): void {
    const operation = ++i.operation, value = this.values(i, true); i.status = 'Preparing';
    // Invoke play before any await to preserve the actual caller's gesture.
    const definition = this.events.get(i.event.id)!;
    const playing = this.backend.playMusic(i.handle, { loop: i.loop, fadeMs: definition.fadeInMs, gainDb: value.gain, busId: definition.busId });
    this.track(playing.then((result) => this.deliver(() => { if (this.disposed || !this.instances.has(i.id) || operation !== i.operation) return; if (!result.ok) { if (result.error.code !== 'AUDIO_LOCKED') this.backend.releaseMusic(i.handle); this.finish(i, result.error); } else { i.status = 'Playing'; i.lastGain = value.gain; this.schedule(); } }), () => this.deliver(() => { if (operation === i.operation && this.instances.has(i.id)) { this.backend.releaseMusic(i.handle); this.finish(i, { code: 'BACKEND_FAILED' }); } })));
  }
  private pause(i: Instance): Result<void> {
    if (this.disposed) return fail('DISPOSED'); if (i.status === 'Paused') return good(); if (!['Playing', 'Preparing'].includes(i.status)) return fail('INSTANCE_ENDED');
    const result = this.backend.pauseMusic(i.handle); if (result.ok) { i.operation++; i.status = 'Paused'; this.schedule(); } return result;
  }
  private resume(i: Instance): Result<void> { if (this.disposed) return fail('DISPOSED'); if (i.status === 'Playing' || i.status === 'Preparing') return good(); if (i.status !== 'Paused') return fail('INSTANCE_ENDED'); try { this.start(i); return good(); } catch { return fail('BACKEND_FAILED'); } }
  private stop(i: Instance, fadeMs: number): Result<void> {
    if (!Number.isFinite(fadeMs) || fadeMs < 0 || fadeMs > 60000) return fail('INVALID_ARGUMENT'); if (!this.instances.has(i.id)) return good(); if (i.status === 'Stopping') return good();
    const operation = ++i.operation; i.status = 'Stopping';
    try { this.track(this.backend.stopMusic(i.handle, fadeMs).then((result) => this.deliver(() => {
      if (operation !== i.operation || !this.instances.has(i.id)) return;
      if (result.ok) this.finish(i);
      else { this.backend.releaseMusic(i.handle); this.finish(i, result.error); }
    }), () => this.deliver(() => {
      if (operation !== i.operation || !this.instances.has(i.id)) return;
      this.backend.releaseMusic(i.handle); this.finish(i, { code: 'BACKEND_FAILED' });
    }))); return good(); } catch { this.backend.releaseMusic(i.handle); this.finish(i, { code: 'BACKEND_FAILED' }); return fail('BACKEND_FAILED'); }
  }
  private record(i: Instance, error: AudioError) { this.errors.push({ instanceId: i.id, eventId: i.event.id, error }); if (this.errors.length > 64) this.errors.shift(); }
  private finish(i: Instance, error?: AudioError): void { if (!this.instances.delete(i.id)) return; i.operation++; if (error) { i.error = error; i.status = 'Failed'; this.record(i, error); } else i.status = 'Ended'; i.release(); this.parameters.clearInstance(i.id); this.schedule(); }
  private schedule(): void {
    this.timer?.(); this.timer = undefined; if (this.disposed || ![...this.instances.values()].some((i) => i.status === 'Playing')) return;
    this.timer = this.scheduler.wakeAfter(1000 / 30, () => {
      this.timer = undefined;
      for (const i of this.instances.values()) if (i.status === 'Playing') {
        if (this.clock.state() === 'closed') { this.finish(i, { code: 'DISPOSED' }); continue; }
        try { const value = this.values(i, true); if (value.gain !== i.lastGain) { const result = this.backend.setMusicGain!(i.handle, value.gain, value.smoothing); if (!result.ok) { this.backend.releaseMusic(i.handle); this.finish(i, result.error); } else i.lastGain = value.gain; } } catch { this.backend.releaseMusic(i.handle); this.finish(i, { code: 'BACKEND_FAILED' }); }
      }
      this.schedule();
    });
  }
  stopOwner(id: Id, fadeMs = 0): void { for (const i of this.instances.values()) if (i.ownerId === id) this.stop(i, fadeMs); }
  stopEmitter(id: Id): void { for (const i of this.instances.values()) if (i.emitterId === id) this.stop(i, 0); }
  ownerInstances(id: Id): number { return [...this.instances.values()].filter((i) => i.ownerId === id).length; }
  inspect() { return { instances: this.instances.size, physicalVoices: this.instances.size, logicalVoices: this.instances.size, paused: [...this.instances.values()].filter((i) => i.status === 'Paused').length, errors: [...this.errors], pendingTasks: this.tasks.size }; }
  dispose(): Promise<Result<void>> {
    if (this.disposal) return this.disposal; this.disposed = true; this.timer?.(); this.timer = undefined; this.offState();
    for (const [cancel, resolve] of this.notifications) { cancel(); resolve(); } this.notifications.clear();
    this.disposal = (async () => { try { await this.backend.dispose(); await Promise.all(this.tasks); for (const i of this.instances.values()) this.finish(i); return good(); } catch { return fail('BACKEND_FAILED'); } })(); return this.disposal;
  }
}
