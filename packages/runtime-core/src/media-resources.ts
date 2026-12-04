import type { AudioError, CancelToken, Id, MediaBackend, MusicHandle, PreparationHandle, Result, Scheduler } from '@audivren/contracts';
import type { ResourceSpec } from './resources.js';
import { CancellationSource } from './cancellation.js';
const fail = (code: AudioError['code']): Result<never> => ({ ok: false, error: { code } });
interface Waiter { token: CancelToken; held: boolean; off(): void; resolve(value: Result<PreparationHandle>): void }
interface Entry { spec: ResourceSpec; generation: number; handle?: MusicHandle; failed: boolean; preparations: number; voices: number; job?: { cancellation: CancellationSource; waiters: Map<number, Waiter>; promise: Promise<void> } }
/** Single prepared BGM domain. PCM and browser media buffers are never conflated. */
export class MediaResources {
  private readonly aliases = new Map<Id, Entry>();
  private readonly entries = new Map<string, Entry>();
  private readonly leases = new Map<number, () => void>();
  private readonly jobs = new Set<Promise<void>>();
  private current: Entry | undefined;
  private nextLease = 0;
  private nextWaiter = 0;
  private disposed = false;
  private disposal: Promise<Result<void>> | undefined;
  private readonly offState: () => void;
  constructor(private readonly backend: MediaBackend, specs: ResourceSpec[], private readonly scheduler: Scheduler, private readonly ttlMs = 30000) {
    for (const spec of specs) { const key = `${spec.targetHash}:${spec.codec}:${spec.mime}`; let e = this.entries.get(key); if (!e) { e = { spec, generation: 0, failed: false, preparations: 0, voices: 0 }; this.entries.set(key, e); } else if (e.spec.frames !== spec.frames || e.spec.sampleRateHz !== spec.sampleRateHz || e.spec.channels !== spec.channels || e.spec.bytes !== spec.bytes) throw new TypeError('Media alias metadata mismatch'); this.aliases.set(spec.id, e); }
    this.offState = backend.onMusicState?.((handle, state) => { const e = this.current; if (e?.handle?.id === handle.id && e.handle.generation === handle.generation && (state === 'Failed' || state === 'Released')) { e.failed = true; this.idle(e); } }) ?? (() => {});
  }
  has(id: Id): boolean { return this.aliases.has(id); }
  physicalId(id: Id): Id | undefined { return this.aliases.get(id)?.spec.id; }
  ready(id: Id): MusicHandle | undefined { const e = this.aliases.get(id); return e && !e.failed ? e.handle : undefined; }
  private idle(e: Entry): void { if (e.job || e.preparations || e.voices) return; if (e.handle) this.backend.releaseMusic(e.handle); delete e.handle; e.failed = false; if (this.current === e) this.current = undefined; }
  private lease(e: Entry, token: CancelToken, held: boolean): Result<PreparationHandle> {
    if (this.disposed || token.cancelled) return fail(this.disposed ? 'DISPOSED' : 'CANCELLED'); if (this.nextLease >= 0xffff_ffff || this.leases.size >= 10000) return fail('VOICE_LIMIT');
    const id = ++this.nextLease; let released = false, cancel = () => {}, off = () => {}; e.preparations++;
    const release = () => { if (released) return; released = true; cancel(); off(); this.leases.delete(id); e.preparations--; this.idle(e); };
    try { if (!held) cancel = this.scheduler.wakeAfter(this.ttlMs, release); off = token.subscribe(release); } catch { release(); return fail('BACKEND_FAILED'); }
    if (released) { off(); return fail('CANCELLED'); } this.leases.set(id, release); return { ok: true, value: { id, generation: e.generation, release } };
  }
  prepare(id: Id, token: CancelToken, held = false): Promise<Result<PreparationHandle>> {
    if (this.disposed || token.cancelled) return Promise.resolve(fail(this.disposed ? 'DISPOSED' : 'CANCELLED')); const e = this.aliases.get(id); if (!e) return Promise.resolve(fail('UNKNOWN_ID'));
    if (this.current && this.current !== e) { this.idle(this.current); if (this.current) return Promise.resolve(fail('VOICE_LIMIT')); }
    if (e.failed && (e.preparations || e.voices)) return Promise.resolve(fail('MEDIA_NOT_READY')); if (e.failed) this.idle(e);
    if (e.handle) return Promise.resolve(this.lease(e, token, held));
    if (e.job?.cancellation.token.cancelled) return Promise.resolve(fail('CANCELLED')); if (this.nextWaiter >= Number.MAX_SAFE_INTEGER) return Promise.resolve(fail('VOICE_LIMIT'));
    let start = false;
    if (!e.job) { e.generation++; e.job = { cancellation: new CancellationSource(), waiters: new Map(), promise: Promise.resolve() }; this.current = e; start = true; }
    const job = e.job, waiterId = ++this.nextWaiter;
    const result = new Promise<Result<PreparationHandle>>((resolve) => { const waiter: Waiter = { token, held, off: () => {}, resolve }; job.waiters.set(waiterId, waiter); waiter.off = token.subscribe(() => { if (!job.waiters.delete(waiterId)) return; waiter.off(); resolve(fail(this.disposed ? 'DISPOSED' : 'CANCELLED')); if (!job.waiters.size) job.cancellation.cancel(); }); });
    if (start) {
      job.promise = Promise.resolve().then(async () => {
        let failure: Result<never> | undefined;
        try { const prepared = await this.backend.prepareMusic(e.spec.id, job.cancellation.token); if (!prepared.ok) failure = prepared; else if (this.disposed || job.cancellation.token.cancelled || !job.waiters.size) { this.backend.releaseMusic(prepared.value); failure = fail(this.disposed ? 'DISPOSED' : 'CANCELLED'); } else e.handle = prepared.value; }
        catch { failure = fail('BACKEND_FAILED'); }
        delete e.job;
        for (const waiter of job.waiters.values()) { waiter.off(); waiter.resolve(failure ?? this.lease(e, waiter.token, waiter.held)); } job.waiters.clear(); this.idle(e);
      }); this.jobs.add(job.promise); void job.promise.finally(() => this.jobs.delete(job.promise));
    }
    return result;
  }
  retainVoice(id: Id): Result<() => void> {
    if (this.disposed) return fail('DISPOSED'); const e = this.aliases.get(id); if (!e?.handle || e.failed) return fail('MEDIA_NOT_READY'); e.voices++; let released = false;
    return { ok: true, value: () => { if (released) return; released = true; e.voices--; this.idle(e); } };
  }
  inspect() { return { registered: this.aliases.size, unique: this.entries.size, prepared: this.current?.handle ? 1 : 0, preparationPins: [...this.entries.values()].reduce((n, e) => n + e.preparations, 0), activeReferences: [...this.entries.values()].reduce((n, e) => n + e.voices, 0), pendingPreparations: this.jobs.size, browserMediaBuffers: 'UNOBSERVABLE' as const }; }
  cancelAll(): void { if (this.disposed) return; this.disposed = true; for (const e of this.entries.values()) if (e.job) { for (const waiter of e.job.waiters.values()) { waiter.off(); waiter.resolve(fail('DISPOSED')); } e.job.waiters.clear(); e.job.cancellation.cancel(); } for (const release of this.leases.values()) release(); }
  dispose(): Promise<Result<void>> {
    if (this.disposal) return this.disposal; this.cancelAll();
    this.disposal = (async () => { await Promise.all(this.jobs); if ([...this.entries.values()].some((e) => e.voices)) return fail('BACKEND_FAILED'); for (const e of this.entries.values()) this.idle(e); this.offState(); this.aliases.clear(); this.entries.clear(); return { ok: true, value: undefined }; })(); return this.disposal;
  }
}
