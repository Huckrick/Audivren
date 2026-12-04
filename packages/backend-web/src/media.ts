import type { AssetProvider, AudioError, CancelToken, MediaBackend, MediaCapabilityProfile, MusicAsset, MusicHandle, MusicMode, MusicState, Result, Scheduler } from '@audivren/contracts';
import type { WebAudioBackend } from './web-audio.js';
import { GainAutomation, dbToAmplitude } from './gain.js';

const ok = (): Result<void> => ({ ok: true, value: undefined });
const fail = (code: AudioError['code']): Result<never> => ({ ok: false, error: { code } });

export interface ResolvedMusicAsset extends MusicAsset { resolvedUrl: string }
export interface MediaOptions { mode: MusicMode; maxBlobBytes?: number; maxPeakEncodedBytes?: number; timeoutMs?: number; busId?: number }
interface Track {
  handle: MusicHandle; asset: ResolvedMusicAsset; mode: MusicMode; state: MusicState;
  element: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainAutomation;
  detach(): void; abort: AbortController; offCaller(): void; offEvents: (() => void)[];
  objectUrl?: string; blobBytes: number; operation: number; previousTime: number;
  stopPromise?: Promise<Result<void>>; cancelStop?: () => void; finishStop?: () => void;
  cancelReason?: AudioError['code'];
  gainDb: number; busId: number;
}

function tokenFrom(signal: AbortSignal): CancelToken {
  return {
    get cancelled() { return signal.aborted; },
    subscribe(cb) {
      if (signal.aborted) { cb(); return () => {}; }
      signal.addEventListener('abort', cb, { once: true });
      return () => signal.removeEventListener('abort', cb);
    },
  };
}

function mediaError(error: unknown): AudioError['code'] {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'AUDIO_LOCKED';
    if (error.name === 'NotSupportedError') return 'MEDIA_UNSUPPORTED';
    if (error.name === 'AbortError') return 'CANCELLED';
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    const codes = ['LOAD_FAILED', 'DECODE_FAILED', 'MEDIA_UNSUPPORTED', 'MEDIA_TIMEOUT', 'CANCELLED', 'BUDGET_EXCEEDED', 'INVALID_ARGUMENT'] as const;
    return codes.find((c) => c === code) ?? 'BACKEND_FAILED';
  }
  return 'BACKEND_FAILED';
}

function ownedArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.buffer instanceof ArrayBuffer) return bytes as Uint8Array<ArrayBuffer>;
  return new Uint8Array(bytes);
}

/** Ordinary Media only; no AudioBuffer decode, precision seek or gapless promise. */
export class WebMediaBackend implements MediaBackend {
  readonly capabilities: MediaCapabilityProfile;
  private readonly tracks = new Map<number, Track>();
  private readonly catalog: Map<number, ResolvedMusicAsset>;
  private readonly jobs = new Set<Promise<Result<MusicHandle>>>();
  private readonly playJobs = new Set<Promise<Result<void>>>();
  private readonly stateListeners = new Set<(handle: MusicHandle, state: MusicState, error?: AudioError) => void>();
  private readonly stateNotifications = new Set<() => void>();
  private nextId = 0;
  private generation = 0;
  private disposed = false;
  private disposal: Promise<void> | undefined;
  private inflightEncoded = 0;
  private copyBytes = 0;
  private blobBytes = 0;
  private peakEncoded = 0;
  private listenerCount = 0;
  private pendingPlays = 0;
  private directVerified = false;
  private blobVerified = false;
  private loopVerified = false;
  private readonly maxBlob: number;
  private readonly maxPeak: number;
  private readonly timeout: number;
  private readonly context: AudioContext;
  private readonly contextChanged: () => void;

  constructor(private readonly backend: WebAudioBackend, private readonly provider: AssetProvider, private readonly scheduler: Scheduler, catalog: ResolvedMusicAsset[], private readonly options: MediaOptions) {
    if (!(backend.context instanceof AudioContext)) throw new TypeError('Media requires a live AudioContext');
    this.context = backend.context; this.catalog = new Map(catalog.map((a) => [a.id, { ...a }]));
    this.maxBlob = options.maxBlobBytes ?? 16 * 1024 * 1024; this.maxPeak = options.maxPeakEncodedBytes ?? 48 * 1024 * 1024; this.timeout = options.timeoutMs ?? 15000;
    if (!['direct', 'blob'].includes(options.mode) || ![this.maxBlob, this.maxPeak, this.timeout].every((n) => Number.isSafeInteger(n) && n > 0) || this.maxPeak < this.maxBlob) throw new TypeError('Invalid Media limits');
    const direct = () => this.directVerified, blob = () => this.blobVerified, loop = () => this.loopVerified;
    this.capabilities = { get direct() { return direct(); }, get blob() { return blob(); }, get ordinaryLoop() { return loop(); }, seek: false };
    this.options = { ...options };
    this.contextChanged = () => { if (this.context.state === 'closed') void this.dispose(); };
    this.context.addEventListener('statechange', this.contextChanged);
  }

  private closed(): boolean { return this.disposed || this.context.state === 'closed'; }
  onMusicState(callback: (handle: MusicHandle, state: MusicState, error?: AudioError) => void): () => void { if (this.disposed) return () => {}; this.stateListeners.add(callback); return () => { this.stateListeners.delete(callback); }; }
  private notify(track: Track, error?: AudioError): void {
    const state = track.state, handle = track.handle, operation = track.operation;
    const cancel = this.scheduler.wakeAfter(0, () => { this.stateNotifications.delete(cancel); if (!this.disposed && (state === 'Released' || this.current(handle)?.operation === operation)) for (const listener of [...this.stateListeners]) listener(handle, state, error); });
    this.stateNotifications.add(cancel);
  }
  private listen(track: Track, event: string, callback: () => void): () => void {
    track.element.addEventListener(event, callback); this.listenerCount++; let active = true;
    return () => { if (!active) return; active = false; track.element.removeEventListener(event, callback); this.listenerCount--; };
  }
  private error(track: Track): AudioError['code'] { const code = track.element.error?.code; return code === 2 ? 'LOAD_FAILED' : code === 3 ? 'DECODE_FAILED' : code === 4 ? 'MEDIA_UNSUPPORTED' : 'BACKEND_FAILED'; }
  private current(handle: MusicHandle): Track | undefined { const t = this.tracks.get(handle.id); return t?.handle.generation === handle.generation ? t : undefined; }

  private waitReady(track: Track): Promise<Result<void>> {
    if (track.element.readyState >= 3) return Promise.resolve(ok());
    return new Promise((resolve) => {
      let done = false; let timer = () => {}; const offs: (() => void)[] = [];
      const finish = (r: Result<void>) => { if (done) return; done = true; timer(); for (const off of offs) off(); track.abort.signal.removeEventListener('abort', cancelled); resolve(r); };
      const cancelled = () => finish(fail(this.closed() ? 'DISPOSED' : track.cancelReason ?? 'CANCELLED'));
      offs.push(this.listen(track, 'canplay', () => finish(ok())), this.listen(track, 'error', () => finish(fail(this.error(track)))));
      track.abort.signal.addEventListener('abort', cancelled, { once: true });
      timer = this.scheduler.wakeAfter(this.timeout, () => finish(fail('MEDIA_TIMEOUT')));
      if (track.abort.signal.aborted) cancelled(); else if (track.element.error) finish(fail(this.error(track)));
    });
  }

  prepareMusic(id: number, token: CancelToken): Promise<Result<MusicHandle>> {
    if (this.closed()) return Promise.resolve(fail('DISPOSED'));
    if (token.cancelled) return Promise.resolve(fail('CANCELLED'));
    const asset = this.catalog.get(id); if (!asset) return Promise.resolve(fail('UNKNOWN_ID'));
    // One prepared track. Selection/fallback must release the old one first.
    if (this.tracks.size || this.jobs.size || this.nextId >= 0xffff_ffff) return Promise.resolve(fail('VOICE_LIMIT'));
    // Zero extra JS copies: peak managed encoded memory is inflight bytes + resulting Blob (2x).
    if (this.options.mode === 'blob' && (asset.bytes > this.maxBlob || asset.bytes * 2 + this.blobBytes > this.maxPeak)) return Promise.resolve(fail('BUDGET_EXCEEDED'));
    const element = document.createElement('audio'); element.preload = 'auto'; element.crossOrigin = 'anonymous';
    let source: MediaElementAudioSourceNode | undefined; let gain: GainAutomation | undefined; let detach: () => void;
    try {
      source = this.context.createMediaElementSource(element); gain = new GainAutomation(this.context.createGain()); source.connect(gain.node);
      const connected = this.backend.attachInput(gain.node, this.options.busId ?? 3); if (!connected.ok) { source.disconnect(); gain.node.disconnect(); return Promise.resolve(connected); } detach = connected.value;
    } catch { source?.disconnect(); gain?.node.disconnect(); return Promise.resolve(fail('BACKEND_FAILED')); }
    const handle = { id: ++this.nextId, generation: ++this.generation };
    const abort = new AbortController();
    const track: Track = { handle, asset, mode: this.options.mode, state: 'Preparing', element, source, gain, detach, abort, offCaller: () => {}, offEvents: [], blobBytes: 0, operation: 0, previousTime: 0, gainDb: 0, busId: this.options.busId ?? 3 };
    this.tracks.set(handle.id, track); track.offCaller = token.subscribe(() => abort.abort());
    track.offEvents.push(
      this.listen(track, 'ended', () => {
        if (element.ended && !element.loop) {
          if (track.finishStop) { track.finishStop(); return; }
          track.state = 'Stopped'; this.notify(track);
        }
      }),
      this.listen(track, 'error', () => { if (track.state !== 'Released') { track.state = 'Failed'; this.notify(track, { code: this.error(track) }); } }),
      this.listen(track, 'timeupdate', () => { const time = element.currentTime; if (element.loop && time + 0.1 < track.previousTime && track.state === 'Playing') this.loopVerified = true; track.previousTime = time; }),
    );
    const job = this.prepare(track); this.jobs.add(job); void job.finally(() => this.jobs.delete(job));
    return new Promise((resolve) => {
      let done = false;
      const complete = (r: Result<MusicHandle>) => { if (done) return; done = true; abort.signal.removeEventListener('abort', cancelled); this.jobs.delete(job); resolve(r); };
      const cancelled = () => { this.releaseMusic(handle); complete(fail(this.closed() ? 'DISPOSED' : track.cancelReason ?? 'CANCELLED')); };
      abort.signal.addEventListener('abort', cancelled, { once: true });
      if (abort.signal.aborted) cancelled();
      void job.then(complete, () => { this.releaseMusic(handle); complete(fail('BACKEND_FAILED')); });
    });
  }

  private async prepare(track: Track): Promise<Result<MusicHandle>> {
    let reserved = 0; let timedOut = false;
    const token = tokenFrom(track.abort.signal);
    const deadline = this.scheduler.wakeAfter(this.timeout, () => { timedOut = true; track.cancelReason = 'MEDIA_TIMEOUT'; track.abort.abort(); });
    try {
      if (track.mode === 'blob') {
        reserved = track.asset.bytes;
        this.inflightEncoded += reserved;
        this.peakEncoded = Math.max(this.peakEncoded, this.inflightEncoded + this.copyBytes + this.blobBytes);
        const bytes = await this.provider.read(track.asset.url, reserved, token);
        if (token.cancelled) throw { code: 'CANCELLED' };
        if (bytes.length !== reserved) throw { code: 'LOAD_FAILED' };
        // Direct non-copying BufferSource view for WebCrypto & Blob (saves 2x transient mobile RAM).
        const view = ownedArrayBufferView(bytes);
        const digest = await crypto.subtle.digest('SHA-256', view);
        const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
        if (hash !== track.asset.targetHash) throw { code: 'LOAD_FAILED' };
        if (token.cancelled || this.closed()) throw { code: 'CANCELLED' };
        const blob = new Blob([view], { type: track.asset.mime });
        track.objectUrl = URL.createObjectURL(blob); track.blobBytes = blob.size; this.blobBytes += blob.size;
        this.peakEncoded = Math.max(this.peakEncoded, this.inflightEncoded + this.copyBytes + this.blobBytes);
        track.element.src = track.objectUrl;
      } else {
        const response = await fetch(track.asset.resolvedUrl, { method: 'HEAD', signal: track.abort.signal, redirect: 'error', credentials: 'same-origin' });
        if (response.status !== 405) {
          const bytes = response.headers.get('content-length');
          if (response.status !== 200 || (bytes !== null && Number(bytes) !== track.asset.bytes)) throw { code: 'LOAD_FAILED' };
        }
        track.element.src = track.asset.resolvedUrl;
      }
      track.element.load(); const ready = await this.waitReady(track); if (!ready.ok) { track.cancelReason = ready.error.code; this.releaseMusic(track.handle); return ready; }
      if (this.closed() || token.cancelled || !this.current(track.handle)) { this.releaseMusic(track.handle); return fail(this.closed() ? 'DISPOSED' : 'CANCELLED'); }
      track.offCaller(); track.offCaller = () => {}; track.state = 'Ready'; return { ok: true, value: track.handle };
    } catch (error) {
      const code = this.closed() ? 'DISPOSED' : timedOut ? 'MEDIA_TIMEOUT' : token.cancelled ? 'CANCELLED' : mediaError(error);
      track.cancelReason = code; this.releaseMusic(track.handle); return fail(code);
    } finally {
      deadline(); this.inflightEncoded -= reserved;
    }
  }

  playMusic(handle: MusicHandle, options: { loop: boolean; fadeMs: number; gainDb?: number; busId?: number }): Promise<Result<void>> {
    const job = this.play(handle, options); this.playJobs.add(job); void job.finally(() => this.playJobs.delete(job)); return job;
  }

  private async play(handle: MusicHandle, options: { loop: boolean; fadeMs: number; gainDb?: number; busId?: number }): Promise<Result<void>> {
    if (this.closed()) return fail('DISPOSED'); const track = this.current(handle); if (!track) return fail('INSTANCE_ENDED');
    if (!Number.isFinite(options.fadeMs) || options.fadeMs < 0 || options.fadeMs > 60000) return fail('INVALID_ARGUMENT');
    if (track.state === 'Preparing') return fail('MEDIA_NOT_READY'); if (track.state === 'Failed') return fail(this.error(track));
    if (this.context.state !== 'running') return fail('AUDIO_LOCKED');
    const db = options.gainDb ?? track.gainDb; if (!Number.isFinite(db) || db < -2400 || db > 720) return fail('INVALID_ARGUMENT');
    if (options.busId !== undefined && options.busId !== track.busId) {
      track.detach();
      const connected = this.backend.attachInput(track.gain.node, options.busId);
      if (!connected.ok) {
        const restored = this.backend.attachInput(track.gain.node, track.busId);
        if (restored.ok) track.detach = restored.value;
        return connected;
      }
      track.detach = connected.value; track.busId = options.busId;
    }
    track.gainDb = db; const target = dbToAmplitude(db);
    track.cancelStop?.(); const operation = ++track.operation; track.element.loop = options.loop;
    // Unseekable 200-only direct streams ignore currentTime = 0; reload src if stopped near end.
    if (track.state === 'Stopped' && track.element.currentTime > 0.05) {
      try { track.element.currentTime = 0; } catch { /* handled below */ }
      if (track.element.currentTime > 0.05) {
        track.element.src = track.objectUrl ?? track.asset.resolvedUrl;
        track.element.load();
      }
    }
    track.gain.set(options.fadeMs ? 0 : target, this.context.currentTime, 0); this.pendingPlays++;
    try {
      // No await before the native call: preserve the real user gesture.
      const playing = track.element.play();
      const result = await new Promise<Result<void>>((resolve) => {
        let done = false;
        const complete = (r: Result<void>) => { if (done) return; done = true; cancelTimer(); track.abort.signal.removeEventListener('abort', cancelled); resolve(r); };
        const cancelled = () => complete(fail(this.closed() ? 'DISPOSED' : 'CANCELLED'));
        const cancelTimer = this.scheduler.wakeAfter(this.timeout, () => {
          if (this.current(handle) && operation === track.operation) track.element.pause();
          complete(fail('MEDIA_TIMEOUT'));
        });
        track.abort.signal.addEventListener('abort', cancelled, { once: true });
        void playing.then(() => complete(ok()), (e: unknown) => complete(fail(mediaError(e))));
      });
      if (!this.current(handle) || operation !== track.operation) return fail('CANCELLED');
      if (!result.ok) return result;
      track.state = 'Playing'; track.previousTime = track.element.currentTime;
      track.gain.set(dbToAmplitude(track.gainDb), this.context.currentTime, options.fadeMs);
      if (track.mode === 'direct') this.directVerified = true; else this.blobVerified = true;
      return ok();
    } catch (error) { return fail(mediaError(error)); }
    finally { this.pendingPlays--; }
  }

  pauseMusic(handle: MusicHandle): Result<void> {
    if (this.closed()) return fail('DISPOSED'); const track = this.current(handle); if (!track) return fail('INSTANCE_ENDED');
    if (track.state === 'Preparing') return fail('MEDIA_NOT_READY');
    if (track.state === 'Failed') return fail(this.error(track));
    track.operation++; track.cancelStop?.(); track.element.pause(); track.state = 'Paused'; return ok();
  }

  setMusicGain(handle: MusicHandle, db: number, rampMs: number): Result<void> {
    if (this.closed()) return fail('DISPOSED'); const t = this.current(handle); if (!t) return fail('INSTANCE_ENDED');
    if (!Number.isFinite(db) || db < -2400 || db > 720 || !Number.isFinite(rampMs) || rampMs < 0 || rampMs > 60000) return fail('INVALID_ARGUMENT');
    t.gainDb = db;
    if (t.state !== 'Stopping') t.gain.set(dbToAmplitude(db), this.context.currentTime, rampMs);
    return ok();
  }

  stopMusic(handle: MusicHandle, fadeMs: number): Promise<Result<void>> {
    if (this.closed()) return Promise.resolve(fail('DISPOSED')); const track = this.current(handle); if (!track) return Promise.resolve(fail('INSTANCE_ENDED'));
    if (!Number.isFinite(fadeMs) || fadeMs < 0 || fadeMs > 60000) return Promise.resolve(fail('INVALID_ARGUMENT'));
    if (track.stopPromise) return track.stopPromise;
    const operation = ++track.operation, target = this.context.currentTime + fadeMs / 1000;
    track.state = 'Stopping'; track.gain.set(0, this.context.currentTime, fadeMs);
    track.stopPromise = new Promise((resolve) => {
      let cancel = () => {}; let settled = false;
      const finish = (r: Result<void>) => { if (settled) return; settled = true; cancel(); delete track.cancelStop; delete track.finishStop; delete track.stopPromise; resolve(r); };
      track.cancelStop = () => finish(fail('CANCELLED'));
      const completeStop = () => {
        track.element.pause();
        try { track.element.currentTime = 0; } catch { /* Release remains available when a direct host cannot reset. */ }
        track.state = 'Stopped';
        finish(ok());
      };
      track.finishStop = () => {
        if (!this.current(handle) || operation !== track.operation) { finish(fail('CANCELLED')); return; }
        completeStop();
      };
      const check = () => {
        if (!this.current(handle) || operation !== track.operation) { finish(fail('CANCELLED')); return; }
        if (this.context.state === 'running' && this.context.currentTime < target) { cancel = this.scheduler.wakeAfter(Math.max(1, (target - this.context.currentTime) * 1000), check); return; }
        completeStop();
      };
      cancel = this.scheduler.wakeAfter(fadeMs, check);
    });
    return track.stopPromise;
  }

  releaseMusic(handle: MusicHandle): void {
    const track = this.current(handle); if (!track) return;
    this.tracks.delete(handle.id); track.operation++; track.state = 'Released'; this.notify(track); track.abort.abort(); track.cancelStop?.(); track.offCaller();
    for (const off of track.offEvents) off(); track.offEvents = [];
    track.element.pause(); track.element.removeAttribute('src'); track.element.load();
    track.detach();
    try { track.source.disconnect(); } catch { /* Already disconnected. */ }
    try { track.gain.node.disconnect(); } catch { /* Already disconnected. */ }
    if (track.objectUrl) URL.revokeObjectURL(track.objectUrl); this.blobBytes -= track.blobBytes; track.blobBytes = 0;
  }

  inspect() {
    let objectUrls = 0;
    const tracks = [];
    for (const t of this.tracks.values()) {
      if (t.objectUrl) objectUrls++;
      tracks.push({
        id: t.handle.id, generation: t.handle.generation, assetId: t.asset.id, state: t.state,
        currentTimeSec: t.element.currentTime, durationSec: Number.isFinite(t.element.duration) ? t.element.duration : null,
        declaredDurationSec: t.asset.durationSec,
        nativeDurationMatchesManifest: Number.isFinite(t.element.duration) && Math.abs(t.element.duration - t.asset.durationSec) <= 0.15,
        paused: t.element.paused, loop: t.element.loop, readyState: t.element.readyState,
      });
    }
    return {
      mode: this.options.mode, mediaElements: this.tracks.size, mediaSourceNodes: this.tracks.size, mediaGains: this.tracks.size,
      objectUrls, blobBytes: this.blobBytes, inflightEncoded: this.inflightEncoded, copyBytes: this.copyBytes,
      peakManagedEncodedBytes: this.peakEncoded, pendingPreparations: this.jobs.size, pendingPlays: this.pendingPlays,
      listeners: this.listenerCount, capabilities: { ...this.capabilities }, tracks,
      decodedPcmInAudioBuffers: 0, browserInternalMediaBuffers: 'UNOBSERVABLE' as const,
    };
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal; this.disposed = true; this.context.removeEventListener('statechange', this.contextChanged);
    for (const track of [...this.tracks.values()]) this.releaseMusic(track.handle);
    for (const cancel of this.stateNotifications) cancel(); this.stateNotifications.clear(); this.stateListeners.clear();
    this.disposal = Promise.all([...this.jobs, ...this.playJobs]).then(() => {}); return this.disposal;
  }
}
