import type { AudioBackend, AudioError, CapabilityProfile, DecodedMeta, Id, PlaySpec, Pose, Result } from '@audivren/contracts';
import { ManualScheduler, VirtualClock } from './virtual-time.js';

interface PendingDecode {
  resolve: (result: Result<DecodedMeta>) => void;
  cancelled: boolean;
  cancelWake: () => void;
}
/** Test double only. Never reads/decodes audio or proves real playback/quality. */
export class MockBackend implements AudioBackend {
  readonly capabilities: CapabilityProfile = { features: ['buffer', 'events', 'bus'], spatial: [], codecs: ['mock'], maxVoices: 32, maxHrtfVoices: 0 };
  readonly commands: { op: string; args: readonly unknown[] }[] = [];
  readonly assets = new Map<Id, DecodedMeta>();
  readonly voices = new Map<Id, PlaySpec>();
  readonly buses = new Map<Id, Id | null>();
  readonly emitters = new Map<Id, Pose>();
  private readonly usedVoices = new Set<Id>();
  private readonly listeners = new Set<(id: Id) => void>();
  private readonly decodes = new Map<Id, PendingDecode>();
  private readonly stopTasks = new Map<Id, () => void>();
  private readonly notifications = new Set<() => void>();
  private disposed = false;
  disposeCount = 0;
  unlockFailure: AudioError | undefined;

  constructor(readonly clock: VirtualClock, readonly scheduler: ManualScheduler, private readonly autoDecode = true) {}
  get pendingDecodes(): number { return this.decodes.size; }
  get listenerCount(): number { return this.listeners.size; }
  private record(op: string, ...args: unknown[]): void { this.commands.push({ op, args }); }
  async unlock(): Promise<Result<void>> {
    if (this.disposed) return { ok: false, error: { code: 'DISPOSED' } };
    if (this.unlockFailure) return { ok: false, error: this.unlockFailure };
    this.clock.resume();
    this.record('unlock');
    return { ok: true, value: undefined };
  }
  decode(id: Id, _bytes: Uint8Array, _mime: string): Promise<Result<DecodedMeta>> {
    if (this.disposed) return Promise.resolve({ ok: false, error: { code: 'DISPOSED' } });
    if (this.decodes.has(id) || this.assets.has(id)) return Promise.resolve({ ok: false, error: { code: 'BACKEND_FAILED' } });
    this.record('decode', id);
    return new Promise((resolve) => {
      const task: PendingDecode = { resolve, cancelled: false, cancelWake: () => {} };
      this.decodes.set(id, task);
      if (this.autoDecode) task.cancelWake = this.scheduler.wakeAfter(0, () => this.completeDecode(id));
    });
  }
  completeDecode(id: Id, result: Result<DecodedMeta> = { ok: true, value: { sampleRateHz: 48000, frames: 4800, channels: 1, pcmBytes: 19200 } }): void {
    const pending = this.decodes.get(id);
    if (!pending) return;
    pending.cancelWake();
    this.decodes.delete(id);
    if (this.disposed) pending.resolve({ ok: false, error: { code: 'DISPOSED' } });
    else if (pending.cancelled) pending.resolve({ ok: false, error: { code: 'CANCELLED' } });
    else {
      if (result.ok) this.assets.set(id, result.value);
      pending.resolve(result);
    }
  }
  releaseAsset(id: Id): void {
    if ([...this.voices.values()].some((v) => v.assetId === id)) throw new Error('Cannot release an active test asset.');
    const task = this.decodes.get(id);
    if (task) task.cancelled = true;
    this.assets.delete(id);
    this.record('releaseAsset', id);
  }
  createBus(id: Id, parentId: Id | null): Result<void> {
    if (this.disposed) return { ok: false, error: { code: 'DISPOSED' } };
    if (this.buses.has(id) || (parentId !== null && !this.buses.has(parentId))) return { ok: false, error: { code: 'INVALID_ARGUMENT' } };
    this.buses.set(id, parentId); this.record('createBus', id, parentId);
    return { ok: true, value: undefined };
  }
  start(id: Id, spec: PlaySpec): Result<void> {
    if (this.disposed) return { ok: false, error: { code: 'DISPOSED' } };
    if (this.clock.state() !== 'running') return { ok: false, error: { code: 'AUDIO_LOCKED' } };
    if (this.usedVoices.has(id)) return { ok: false, error: { code: 'INVALID_ARGUMENT' } };
    if (!this.assets.has(spec.assetId)) return { ok: false, error: { code: 'ASSET_NOT_READY' } };
    if (!this.buses.has(spec.busId)) return { ok: false, error: { code: 'UNKNOWN_ID' } };
    if (this.voices.size >= this.capabilities.maxVoices) return { ok: false, error: { code: 'VOICE_LIMIT' } };
    this.usedVoices.add(id); this.voices.set(id, spec); this.record('start', id, spec);
    return { ok: true, value: undefined };
  }
  stop(id: Id, atSec: number, fadeMs: number): void {
    if (!this.voices.has(id) || this.stopTasks.has(id)) return;
    const target = atSec + fadeMs / 1000;
    const check = () => {
      if (this.clock.state() === 'closed' || this.clock.nowSec() >= target) this.finish(id);
      else this.stopTasks.set(id, this.scheduler.wakeAfter(Math.max(1, (target - this.clock.nowSec()) * 1000), check));
    };
    this.stopTasks.set(id, this.scheduler.wakeAfter(Math.max(0, (target - this.clock.nowSec()) * 1000), check));
    this.record('stop', id, atSec, fadeMs);
  }
  finish(id: Id): void {
    if (!this.voices.delete(id)) return;
    this.stopTasks.get(id)?.(); this.stopTasks.delete(id);
    const cancel = this.scheduler.wakeAfter(0, () => {
      this.notifications.delete(cancel);
      if (!this.disposed) for (const listener of [...this.listeners]) listener(id);
    });
    this.notifications.add(cancel);
  }
  /** Deliberately violates backend notification timing, for Core fault-injection tests. */
  emitRawEnded(id: Id): void { for (const listener of [...this.listeners]) listener(id); }
  onEnded(callback: (voice: Id) => void): () => void {
    if (this.disposed) return () => {};
    this.listeners.add(callback);
    return () => { this.listeners.delete(callback); };
  }
  setBusGain(...args: [Id, number, number, number]): void { this.record('setBusGain', ...args); }
  setVoiceGain(...args: [Id, number, number, number]): void { this.record('setVoiceGain', ...args); }
  setRate(...args: [Id, number, number]): void { this.record('setRate', ...args); }
  setFilter(...args: [Id, number, number, number]): void { this.record('setFilter', ...args); }
  setListener(...args: [Pose, number]): void { this.record('setListener', ...args); }
  setEmitter(id: Id, pose: Pose, atSec: number): void { this.emitters.set(id, pose); this.record('setEmitter', id, pose, atSec); }
  removeEmitter(id: Id): void { this.emitters.delete(id); this.record('removeEmitter', id); }
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true; this.disposeCount++;
    for (const id of [...this.decodes.keys()]) this.completeDecode(id);
    for (const cancel of this.stopTasks.values()) cancel();
    for (const cancel of this.notifications) cancel();
    this.stopTasks.clear(); this.notifications.clear(); this.listeners.clear();
    this.voices.clear(); this.usedVoices.clear(); this.assets.clear(); this.buses.clear(); this.emitters.clear();
    this.clock.close();
  }
}
