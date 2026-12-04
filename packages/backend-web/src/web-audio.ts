import type { AudioBackend, CapabilityProfile, Clock, DecodedMeta, Id, PlaySpec, Result, Scheduler } from '@audivren/contracts';
import { GainAutomation, dbToAmplitude, disconnectNode as disconnect, fail, inRange, ok, validId } from './gain.js';
import type { WebSpatialExtension } from './spatial-types.js';
import type { WebFilterExtension } from './filter-types.js';

export type AudioSessionType = 'auto' | 'ambient' | 'playback';
export interface WebAudioOptions {
  context?: BaseAudioContext;
  output?: AudioNode;
  maxVoices?: number;
  unlockTimeoutMs?: number;
  /** Opt-in iOS 16.4+ navigator.audioSession.type override; 'auto' leaves OS default untouched. */
  audioSessionType?: AudioSessionType;
  spatial?: (context: BaseAudioContext) => WebSpatialExtension;
  filters?: (context: BaseAudioContext) => WebFilterExtension;
}
export interface BackendInspection {
  voices: number; voiceGains: number; externalInputs: number; buses: number; userGains: number;
  assets: number; pcmBytes: number; pendingDecodes: number; listeners: number; pendingNotifications: number;
  ownsContext: boolean; contextState: AudioContextState;
}
interface Voice {
  source: AudioBufferSourceNode;
  gain: GainAutomation;
  asset: Id;
  stopping: boolean;
  stopEndSec?: number;
  rate: number;
  disconnectSpatial?: () => void;
  disconnectFilter?: () => void;
}
const LIVE_DECLICK_MS = 5;

export class WebAudioBackend implements AudioBackend {
  readonly context: BaseAudioContext;
  readonly clock: Clock;
  readonly capabilities: CapabilityProfile;
  readonly spatialControl?: WebSpatialExtension;
  readonly filterControl?: WebFilterExtension;
  readonly #scheduler: Scheduler;
  readonly #live: AudioContext | undefined;
  readonly #ownsContext: boolean;
  readonly #offline: boolean;
  readonly #output: AudioNode;
  readonly #unlockTimeoutMs: number;
  readonly #audioSessionType: AudioSessionType;
  readonly #assets = new Map<Id, AudioBuffer>();
  readonly #pendingDecodes = new Set<Id>();
  readonly #invalidatedDecodes = new Set<Id>();
  readonly #assetRefs = new Map<Id, number>();
  readonly #voices = new Map<Id, Voice>();
  readonly #buses = new Map<Id, GainAutomation>();
  readonly #attachedInputs = new Map<AudioNode, () => void>();
  #userGain: GainAutomation | undefined;
  readonly #listeners = new Set<(voice: Id) => void>();
  readonly #notifications = new Set<() => void>();
  #disposed = false;
  #disposal: Promise<void> | undefined;
  #wasRunning = false;
  #interruptRetry: (() => void) | undefined;
  readonly #contextChanged: () => void;
  readonly #verifiedCodec: (mime: string) => void;

  constructor(scheduler: Scheduler, options: WebAudioOptions = {}) {
    this.#scheduler = scheduler;
    const maxVoices = options.maxVoices ?? 32, unlockTimeoutMs = options.unlockTimeoutMs ?? 300;
    if (!Number.isInteger(maxVoices) || !inRange(maxVoices, 1, 256) || !Number.isFinite(unlockTimeoutMs) || unlockTimeoutMs <= 0 || (options.output && !options.context)) throw new TypeError();
    this.#unlockTimeoutMs = unlockTimeoutMs;
    this.#audioSessionType = options.audioSessionType ?? 'auto';
    this.context = options.context ?? new AudioContext();
    this.#live = this.context instanceof AudioContext ? this.context : undefined;
    this.#ownsContext = !options.context;
    this.#offline = typeof OfflineAudioContext !== 'undefined' && this.context instanceof OfflineAudioContext;
    this.#output = options.output ?? this.context.destination;
    if (this.#output.context !== this.context) throw new TypeError();
    this.#wasRunning = this.context.state === 'running';
    this.clock = { nowSec: () => this.context.currentTime, state: () => this.context.state === 'running' ? 'running' : this.context.state === 'closed' ? 'closed' : 'suspended' };
    const codecs = new Set<string>();
    try {
      if (options.filters) this.filterControl = options.filters(this.context);
      if (options.spatial) this.spatialControl = options.spatial(this.context);
    } catch (error) {
      this.filterControl?.dispose();
      if (this.#ownsContext) void this.#live?.close();
      throw error;
    }
    const features = ['buffer', 'bus', 'loop'];
    if (this.filterControl) features.push('filter');
    if (this.#offline) features.push('offline-render');
    if (this.spatialControl) features.push('spatial');
    this.capabilities = { features, spatial: this.spatialControl ? ['equalpower', 'hrtf'] : [], get codecs() { return [...codecs]; }, maxVoices, maxHrtfVoices: this.spatialControl?.maxHrtfVoices ?? 0 };
    this.#verifiedCodec = (mime) => codecs.add(mime);
    const recover = () => {
      if (this.#disposed || !this.#live || !this.#wasRunning || (this.context.state as string) !== 'interrupted') return;
      this.#interruptRetry?.();
      this.#interruptRetry = this.#scheduler.wakeAfter(120, () => {
        this.#interruptRetry = undefined;
        if (!this.#disposed && (this.context.state as string) === 'interrupted') void this.#live!.resume().catch(() => {});
      });
    };
    this.#contextChanged = () => {
      const state = this.context.state as string;
      if (state === 'running') { this.#wasRunning = true; this.#interruptRetry?.(); this.#interruptRetry = undefined; }
      else if (state === 'interrupted') recover();
      else if (state === 'closed' && !this.#disposed) {
        for (const id of [...this.#voices.keys()]) this.#finish(id);
        this.#assets.clear(); this.#disconnectBuses(); this.spatialControl?.dispose(); this.filterControl?.dispose();
      }
    };
    this.context.addEventListener('statechange', this.#contextChanged);
  }

  #closed(): boolean { return this.#disposed || this.clock.state() === 'closed'; }
  #locked(): boolean { return !this.#offline && this.context.state !== 'running'; }

  async unlock(): Promise<Result<void>> {
    if (this.#closed()) return fail('DISPOSED');
    if (this.#offline) return ok();
    try {
      if (!this.#live) return fail('BACKEND_FAILED');
      if (this.#audioSessionType !== 'auto' && typeof navigator !== 'undefined') {
        const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (s) try { s.type = this.#audioSessionType; } catch { /* Policy restricted. */ }
      }
      try {
        const node = this.context.createBufferSource();
        node.buffer = this.context.createBuffer(1, 1, 22050);
        node.connect(this.#output);
        node.onended = () => { node.onended = null; disconnect(node); };
        node.start(0);
      } catch { /* Non-fatal; resume() still runs. */ }
      const p = this.#live.resume();
      const resumed = await new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (v: boolean) => { if (settled) return; settled = true; cancel(); resolve(v); };
        const cancel = this.#scheduler.wakeAfter(this.#unlockTimeoutMs, () => done(this.context.state === 'running'));
        void p.then(() => done(this.context.state === 'running'), () => done(false));
      });
      if (this.#closed()) return fail('DISPOSED');
      if (resumed) { this.#wasRunning = true; return ok(); }
      return fail('AUDIO_LOCKED');
    } catch { return fail('AUDIO_LOCKED'); }
  }

  async decode(id: Id, bytes: Uint8Array, mime: string): Promise<Result<DecodedMeta>> {
    if (this.#closed()) return fail('DISPOSED');
    if (!validId(id) || !bytes.byteLength || !mime || this.#assets.has(id) || this.#pendingDecodes.has(id)) return fail('INVALID_ARGUMENT');
    this.#pendingDecodes.add(id);
    try {
      const decoded = await this.context.decodeAudioData(bytes.slice().buffer);
      if (this.#closed()) return fail('DISPOSED');
      if (this.#invalidatedDecodes.has(id)) return fail('CANCELLED');
      this.#assets.set(id, decoded); this.#verifiedCodec(mime);
      return { ok: true, value: { sampleRateHz: decoded.sampleRate, frames: decoded.length, channels: decoded.numberOfChannels, pcmBytes: decoded.length * decoded.numberOfChannels * 4 } };
    } catch {
      return this.#closed() ? fail('DISPOSED') : this.#invalidatedDecodes.has(id) ? fail('CANCELLED') : fail('DECODE_FAILED');
    } finally {
      this.#pendingDecodes.delete(id); this.#invalidatedDecodes.delete(id);
    }
  }

  releaseAsset(id: Id): void {
    if ((this.#assetRefs.get(id) ?? 0) !== 0) throw new Error('Active asset');
    if (this.#pendingDecodes.has(id)) this.#invalidatedDecodes.add(id);
    this.#assets.delete(id);
  }

  createBus(id: Id, parentId: Id | null): Result<void> {
    if (this.#closed()) return fail('DISPOSED');
    if (!validId(id) || this.#buses.has(id) || (parentId === null ? !!this.#userGain : !this.#buses.has(parentId))) return fail('INVALID_ARGUMENT');
    try {
      const bus = new GainAutomation(this.context.createGain());
      if (parentId === null) {
        this.#userGain = new GainAutomation(this.context.createGain());
        bus.node.connect(this.#userGain.node); this.#userGain.node.connect(this.#output);
      } else bus.node.connect(this.#buses.get(parentId)!.node);
      this.#buses.set(id, bus); return ok();
    } catch { return fail('BACKEND_FAILED'); }
  }

  #time(atSec: number, rampMs = 0): number {
    if (!Number.isFinite(atSec) || !Number.isFinite(rampMs) || atSec < 0 || rampMs < 0) throw new RangeError();
    return Math.max(this.context.currentTime, atSec);
  }

  setBusGain(id: Id, db: number, atSec: number, rampMs: number): void {
    if (!inRange(db, -120, 24) || !this.#buses.has(id)) throw new RangeError();
    this.#buses.get(id)!.set(dbToAmplitude(db), this.#time(atSec, rampMs), rampMs);
  }

  setUserGain(db: number, rampMs = 20): Result<void> {
    if (this.#closed()) return fail('DISPOSED');
    if (!inRange(db, -120, 6) || !Number.isFinite(rampMs) || rampMs < 0 || !this.#userGain) return fail('INVALID_ARGUMENT');
    this.#userGain.set(dbToAmplitude(db), this.context.currentTime, rampMs); return ok();
  }

  /** Web-only optional modules connect to the same real Bus/UserGain graph. */
  attachInput(input: AudioNode, busId: Id): Result<() => void> {
    if (this.#closed()) return fail('DISPOSED');
    const bus = this.#buses.get(busId);
    if (!bus || input.context !== this.context || this.#attachedInputs.has(input)) return fail('INVALID_ARGUMENT');
    try {
      input.connect(bus.node);
      const unbind = () => { if (!this.#attachedInputs.delete(input)) return; try { input.disconnect(bus.node); } catch { /* Already disconnected. */ } };
      this.#attachedInputs.set(input, unbind); return { ok: true, value: unbind };
    } catch { return fail('BACKEND_FAILED'); }
  }

  preflight(specs: readonly PlaySpec[]): Result<void> {
    if (this.#closed()) return fail('DISPOSED');
    if (this.#locked()) return fail('AUDIO_LOCKED');
    if (this.#voices.size + specs.length > this.capabilities.maxVoices) return fail('VOICE_LIMIT');
    let emitters: Id[] | undefined;
    for (const s of specs) {
      if (!this.#assets.has(s.assetId) || !this.#buses.has(s.busId)) return fail('ASSET_NOT_READY');
      if (s.emitterId !== undefined) (emitters ??= []).push(s.emitterId);
    }
    return emitters && this.spatialControl?.preflight ? this.spatialControl.preflight(emitters) : ok();
  }

  start(id: Id, spec: PlaySpec): Result<void> {
    if (this.#closed()) return fail('DISPOSED');
    if (this.#locked()) return fail('AUDIO_LOCKED');
    if (
      !validId(id) || this.#voices.has(id)
      || !inRange(spec.atSec, 0, Infinity) || !inRange(spec.offsetSec, 0, Infinity) || !inRange(spec.gainDb, -2400, 720) || !inRange(spec.rate, 1 / 16, 16)
      || (spec.fadeInMs !== undefined && !inRange(spec.fadeInMs, 0, 60000))
      || (spec.filterHz !== undefined && (!inRange(spec.filterHz, 20, 24000) || !this.filterControl))
      || (spec.emitterId !== undefined && (!validId(spec.emitterId) || !this.spatialControl))
    ) return fail('INVALID_ARGUMENT');
    const buffer = this.#assets.get(spec.assetId); if (!buffer) return fail('ASSET_NOT_READY');
    const bus = this.#buses.get(spec.busId); if (!bus) return fail('UNKNOWN_ID');
    const loop = spec.loop ? { startSec: spec.loop.startSec, endSec: Math.min(spec.loop.endSec, buffer.duration) } : undefined;
    if (spec.offsetSec >= buffer.duration || (loop && (!inRange(loop.startSec, 0, loop.endSec) || loop.startSec >= loop.endSec || !Number.isFinite(spec.loop!.endSec) || spec.loop!.endSec > buffer.duration + 0.01))) return fail('INVALID_ARGUMENT');
    if (this.#voices.size >= this.capabilities.maxVoices) return fail('VOICE_LIMIT');
    let source: AudioBufferSourceNode | undefined, gain: GainAutomation | undefined, disconnectFilter: (() => void) | undefined, disconnectSpatial: (() => void) | undefined;
    const rollback = () => { disconnectSpatial?.(); disconnectFilter?.(); disconnect(source); disconnect(gain?.node); };
    try {
      source = this.context.createBufferSource(); gain = new GainAutomation(this.context.createGain());
      source.buffer = buffer; source.playbackRate.setValueAtTime(spec.rate, spec.atSec);
      const amp = dbToAmplitude(spec.gainDb);
      if (spec.fadeInMs && spec.fadeInMs > 0) { gain.set(0, spec.atSec, 0); gain.set(amp, spec.atSec, spec.fadeInMs); }
      else gain.set(amp, spec.atSec, 0);
      if (loop) { source.loop = true; source.loopStart = loop.startSec; source.loopEnd = loop.endSec; }
      source.connect(gain.node);
      let out: AudioNode = gain.node;
      if (this.filterControl && spec.filterHz !== undefined) {
        const filtered = this.filterControl.connectVoice(id, gain.node);
        if (!filtered.ok) { rollback(); return filtered; }
        out = filtered.value.output; disconnectFilter = filtered.value.disconnect;
        const applied = this.filterControl.setFilter(id, spec.filterHz, spec.atSec, 0);
        if (!applied.ok) { rollback(); return applied; }
      }
      if (spec.emitterId !== undefined) {
        const conn = this.spatialControl!.connectVoice(id, spec.emitterId, out, bus.node);
        if (!conn.ok) { rollback(); return conn; }
        disconnectSpatial = conn.value;
      } else out.connect(bus.node);
      const v: Voice = { source, gain, asset: spec.assetId, stopping: false, rate: spec.rate };
      if (disconnectSpatial) v.disconnectSpatial = disconnectSpatial;
      if (disconnectFilter) v.disconnectFilter = disconnectFilter;
      this.#voices.set(id, v);
      this.#assetRefs.set(spec.assetId, (this.#assetRefs.get(spec.assetId) ?? 0) + 1);
      source.onended = () => this.#finish(id);
      source.start(spec.atSec, spec.offsetSec);
      return ok();
    } catch {
      if (this.#voices.has(id)) this.#finish(id, false); else rollback();
      return fail('BACKEND_FAILED');
    }
  }

  stop(id: Id, atSec: number, fadeMs: number): void {
    const voice = this.#voices.get(id); if (!voice) return;
    const at = this.#time(atSec, fadeMs);
    const ms = (!this.#offline && this.context.state === 'running' && fadeMs === 0) ? LIVE_DECLICK_MS : fadeMs;
    const endSec = at + ms / 1000;
    if (voice.stopping && voice.stopEndSec !== undefined && endSec >= voice.stopEndSec) return;
    voice.stopping = true; voice.stopEndSec = endSec;
    if (this.#locked()) { try { voice.source.stop(); } catch { /* Stopped. */ } this.#finish(id); return; }
    voice.gain.set(0, at, ms);
    try { voice.source.stop(endSec); } catch { this.#finish(id); }
  }

  setVoiceGain(id: Id, db: number, atSec: number, rampMs: number): void {
    const voice = this.#voices.get(id);
    if (!voice || voice.stopping || !inRange(db, -2400, 720)) throw new RangeError();
    voice.gain.set(dbToAmplitude(db), this.#time(atSec, rampMs), rampMs);
  }

  setRate(id: Id, rate: number, atSec: number, rampMs = 0): void {
    const voice = this.#voices.get(id);
    if (!voice || voice.stopping || !inRange(rate, 1 / 16, 16) || !Number.isFinite(rampMs) || rampMs < 0) throw new RangeError();
    const at = this.#time(atSec, rampMs), p = voice.source.playbackRate;
    p.cancelScheduledValues(at);
    if (rampMs > 0) { p.setValueAtTime(voice.rate, at); p.linearRampToValueAtTime(rate, at + rampMs / 1000); }
    else p.setValueAtTime(rate, at);
    voice.rate = rate;
  }

  #finish(id: Id, notify = true): void {
    const voice = this.#voices.get(id); if (!voice) return;
    this.#voices.delete(id); voice.source.onended = null;
    disconnect(voice.source); voice.disconnectSpatial?.(); voice.disconnectFilter?.(); disconnect(voice.gain.node);
    const refs = (this.#assetRefs.get(voice.asset) ?? 1) - 1;
    if (refs === 0) this.#assetRefs.delete(voice.asset); else this.#assetRefs.set(voice.asset, refs);
    if (!notify || this.#disposed) return;
    const cancel = this.#scheduler.wakeAfter(0, () => {
      this.#notifications.delete(cancel);
      if (!this.#disposed) for (const l of [...this.#listeners]) l(id);
    });
    this.#notifications.add(cancel);
  }

  onEnded(callback: (voice: Id) => void): () => void {
    if (this.#disposed) return () => {};
    this.#listeners.add(callback); return () => { this.#listeners.delete(callback); };
  }

  inspect(): BackendInspection {
    let pcmBytes = 0;
    for (const b of this.#assets.values()) pcmBytes += b.length * b.numberOfChannels * 4;
    return {
      voices: this.#voices.size, voiceGains: this.#voices.size, externalInputs: this.#attachedInputs.size,
      buses: this.#buses.size, userGains: this.#userGain ? 1 : 0, assets: this.#assets.size, pcmBytes,
      pendingDecodes: this.#pendingDecodes.size, listeners: this.#listeners.size,
      pendingNotifications: this.#notifications.size, ownsContext: this.#ownsContext, contextState: this.context.state,
    };
  }

  #disconnectBuses(): void {
    for (const fn of this.#attachedInputs.values()) fn(); this.#attachedInputs.clear();
    for (const bus of this.#buses.values()) disconnect(bus.node); this.#buses.clear();
    disconnect(this.#userGain?.node); this.#userGain = undefined;
  }

  dispose(): Promise<void> {
    if (this.#disposal) return this.#disposal;
    this.#disposed = true;
    this.#interruptRetry?.(); this.#interruptRetry = undefined;
    this.#disposal = Promise.resolve().then(async () => {
      this.context.removeEventListener('statechange', this.#contextChanged);
      for (const cancel of this.#notifications) cancel(); this.#notifications.clear(); this.#listeners.clear();
      for (const [id, voice] of [...this.#voices]) { voice.source.onended = null; try { voice.source.stop(); } catch { /* Already ended source. */ } this.#finish(id, false); }
      this.#assets.clear(); this.#disconnectBuses();
      this.spatialControl?.dispose();
      this.filterControl?.dispose();
      if (this.#ownsContext && this.#live && this.context.state !== 'closed') await this.#live.close();
    });
    return this.#disposal;
  }
}
