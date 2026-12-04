import type { AssetProvider, AudioBackend, CancelToken, DecodedMeta, Id, PreparationHandle, Result, Scheduler } from '@audivren/contracts';
import { CancellationSource } from './cancellation.js';
import { fail, good, pFail, runHostTask, validId } from './result.js';

export interface ResourceSpec {
  id: Id; targetHash: string; url: string; mime: string; codec: string;
  bytes: number; frames: number; sampleRateHz: number; channels: number;
}
export interface ResourceLimits {
  sampleRateHz: number; steadyPcmBytes: number; peakPcmBytes: number;
  encodedBytes: number; idleCacheBytes: number;
  downloads?: number; decodes?: number; leaseTtlMs?: number;
}
export interface AssetRegistry { registerAsset(id: Id, meta: DecodedMeta): Result<void>; unregisterAsset(id: Id): Result<void> }
interface Waiter { tok: CancelToken; held: boolean; res(r: Result<PreparationHandle>): void; off(): void }
interface Job { cancel: CancellationSource; waiters: Map<number, Waiter>; p: Promise<void> }
interface Entry { spec: ResourceSpec; pid: Id; gen: number; lru: number; meta?: DecodedMeta; job?: Job; bp: number; pp: number; av: number }
/** Cancellation-aware bounded control queue. Native decode cancellation is separate. */
class Slots {
  #active = 0;
  readonly #limit: number;
  readonly #q: { tok: CancelToken; res(v: (() => void) | undefined): void; off(): void }[] = [];
  constructor(limit: number) { this.#limit = limit; }
  take(tok: CancelToken): Promise<(() => void) | undefined> {
    if (tok.cancelled) return Promise.resolve(undefined);
    return new Promise((res) => {
      const item = { tok, res, off: () => {} }; this.#q.push(item);
      item.off = tok.subscribe(() => { const i = this.#q.indexOf(item); if (i >= 0) { this.#q.splice(i, 1); item.off(); res(undefined); } });
      this.#pump();
    });
  }
  #pump(): void {
    while (this.#active < this.#limit && this.#q.length) {
      const next = this.#q.shift()!; next.off();
      if (next.tok.cancelled) { next.res(undefined); continue; }
      this.#active++; let done = false;
      next.res(() => { if (done) return; done = true; this.#active--; this.#pump(); });
    }
  }
  inspect() { return { active: this.#active, queued: this.#q.length }; }
}
/** Tracks encoded, copy, reserved, steady PCM, active refs, and pending tasks. */
export class ResourceManager {
  readonly #backend: AudioBackend;
  readonly #assets: AssetProvider;
  readonly #scheduler: Scheduler;
  readonly #limits: ResourceLimits;
  readonly #registry: AssetRegistry;
  readonly #verify: ((bytes: Uint8Array, hash: string) => Promise<boolean>) | undefined;
  readonly #aliases = new Map<Id, Entry>();
  readonly #entries = new Map<string, Entry>();
  readonly #jobs = new Set<Promise<void>>();
  readonly #leases = new Map<number, () => void>();
  readonly #dl: Slots;
  readonly #dec: Slots;
  #pcm = 0; #res = 0; #enc = 0; #cpy = 0; #peakPcm = 0; #peakEnc = 0; #overshoot = 0;
  #time = 0; #nextLease = 0; #nextWaiter = 0; #pending = 0; #disposed = false;
  #disposal: Promise<Result<void>> | undefined;

  constructor(backend: AudioBackend, assets: AssetProvider, scheduler: Scheduler, limits: ResourceLimits, registry: AssetRegistry, verify?: (bytes: Uint8Array, hash: string) => Promise<boolean>) {
    this.#backend = backend; this.#assets = assets; this.#scheduler = scheduler; this.#registry = registry; this.#verify = verify;
    const dl = limits.downloads ?? 4, dec = limits.decodes ?? 2, ttl = limits.leaseTtlMs ?? 30000;
    if ([limits.sampleRateHz, limits.steadyPcmBytes, limits.peakPcmBytes, limits.encodedBytes, limits.idleCacheBytes, dl, dec, ttl].some((n) => !Number.isSafeInteger(n) || n < 0) || limits.sampleRateHz < 8000 || limits.steadyPcmBytes < 1 || limits.peakPcmBytes < limits.steadyPcmBytes || limits.encodedBytes < 1 || dl < 1 || dec < 1 || ttl < 1) throw new TypeError();
    this.#dl = new Slots(dl); this.#dec = new Slots(dec); this.#limits = { ...limits };
  }
  register(spec: ResourceSpec): Result<void> {
    if (this.#disposed) return fail('DISPOSED');
    if (this.#aliases.size >= 10000 || !validId(spec.id) || !/^[0-9a-f]{64}$/.test(spec.targetHash) || ![spec.bytes, spec.frames, spec.channels, spec.sampleRateHz].every((n) => Number.isSafeInteger(n) && n > 0) || spec.channels > 2 || spec.sampleRateHz < 8000 || spec.sampleRateHz > 96000 || spec.frames / spec.sampleRateHz > 30 || !spec.url || !spec.mime || !spec.codec || this.#aliases.has(spec.id)) return fail('INVALID_ARGUMENT');
    const key = `${spec.targetHash}:${spec.codec}:${spec.mime}:${this.#limits.sampleRateHz}`;
    let e = this.#entries.get(key);
    if (e && (e.spec.frames !== spec.frames || e.spec.sampleRateHz !== spec.sampleRateHz || e.spec.channels !== spec.channels || e.spec.bytes !== spec.bytes)) return fail('INVALID_ARGUMENT');
    if (!e) { e = { spec: { ...spec }, pid: spec.id, gen: 0, lru: ++this.#time, bp: 0, pp: 0, av: 0 }; this.#entries.set(key, e); }
    this.#aliases.set(spec.id, e); return good();
  }
  physicalId(id: Id): Id | undefined { return this.#aliases.get(id)?.pid; }
  isReady(id: Id): boolean { return !!this.#aliases.get(id)?.meta; }
  #touch(e: Entry): void { e.lru = ++this.#time; }
  #idle(e: Entry): boolean { return !!e.meta && !e.job && !e.bp && !e.pp && !e.av; }
  #evict(e: Entry): boolean {
    if (!this.#idle(e)) return false;
    let r: Result<void>; try { r = this.#registry.unregisterAsset(e.pid); } catch { return false; } if (!r.ok) return false;
    try { this.#backend.releaseAsset(e.pid); } catch { try { this.#registry.registerAsset(e.pid, e.meta!); } catch { /* Keep accounted buffer. */ } return false; }
    this.#pcm -= e.meta!.pcmBytes; delete e.meta; return true;
  }
  #idleSorted(): Entry[] {
    const list: Entry[] = []; for (const e of this.#entries.values()) if (this.#idle(e)) list.push(e);
    return list.sort((a, b) => a.lru - b.lru);
  }
  #room(est: number, steady = false): boolean {
    const fits = () => steady ? this.#pcm + est <= this.#limits.steadyPcmBytes : this.#pcm + this.#res + est <= this.#limits.peakPcmBytes;
    if (fits()) return true;
    for (const e of this.#idleSorted()) { this.#evict(e); if (fits()) return true; }
    return fits();
  }
  trim(all = false): void {
    let bytes = 0; for (const e of this.#entries.values()) if (this.#idle(e)) bytes += e.meta!.pcmBytes;
    const limit = all ? 0 : this.#limits.idleCacheBytes;
    if (bytes <= limit) return;
    for (const e of this.#idleSorted()) { if (bytes <= limit) break; const sz = e.meta!.pcmBytes; if (this.#evict(e)) bytes -= sz; }
  }
  #lease(e: Entry, tok: CancelToken, held = false): Result<PreparationHandle> {
    if (this.#disposed) return fail('DISPOSED');
    if (tok.cancelled) return fail('CANCELLED');
    if (this.#nextLease >= 0xffff_ffff || this.#leases.size >= 10000) return fail('VOICE_LIMIT');
    const id = ++this.#nextLease, generation = e.gen; e.pp++; this.#touch(e);
    let released = false, cancelExp = () => {}, off = () => {};
    const release = () => { if (released) return; released = true; cancelExp(); off(); this.#leases.delete(id); e.pp--; this.#touch(e); this.trim(); };
    try { if (!held) cancelExp = this.#scheduler.wakeAfter(this.#limits.leaseTtlMs ?? 30000, release); } catch { e.pp--; return fail('BACKEND_FAILED'); }
    try { off = tok.subscribe(release); } catch { cancelExp(); e.pp--; return fail('BACKEND_FAILED'); }
    if (released) { off(); return fail('CANCELLED'); }
    this.#leases.set(id, release); return { ok: true, value: { id, generation, release } };
  }
  prepare(id: Id, token: CancelToken): Promise<Result<PreparationHandle>> { return this.#prep(id, token, false); }
  prepareUntilReleased(id: Id, token: CancelToken): Promise<Result<PreparationHandle>> { return this.#prep(id, token, true); }
  #prep(id: Id, tok: CancelToken, held: boolean): Promise<Result<PreparationHandle>> {
    if (this.#disposed) return pFail('DISPOSED');
    if (tok.cancelled) return pFail('CANCELLED');
    const e = this.#aliases.get(id); if (!e) return pFail('UNKNOWN_ID');
    if (e.meta) return Promise.resolve(this.#lease(e, tok, held));
    if (e.job?.cancel.token.cancelled) return pFail('CANCELLED');
    if (this.#nextWaiter >= Number.MAX_SAFE_INTEGER || this.#jobs.size >= 10000 || this.#pending >= 10000) return pFail('VOICE_LIMIT');
    let start = false;
    if (!e.job) { e.gen++; e.job = { cancel: new CancellationSource(), waiters: new Map(), p: Promise.resolve() }; start = true; }
    const job = e.job, wid = ++this.#nextWaiter;
    const p = new Promise<Result<PreparationHandle>>((res) => {
      const w: Waiter = { tok, held, res, off: () => {} }; job.waiters.set(wid, w); this.#pending++;
      w.off = tok.subscribe(() => {
        if (!job.waiters.delete(wid)) return; this.#pending--; w.off(); res(fail(this.#disposed ? 'DISPOSED' : 'CANCELLED'));
        if (!job.waiters.size) job.cancel.cancel();
      });
    });
    if (start) { job.p = Promise.resolve().then(() => this.#run(e, job)); this.#jobs.add(job.p); void job.p.finally(() => this.#jobs.delete(job.p)); }
    return p;
  }
  async #run(e: Entry, job: Job): Promise<void> {
    const tok = job.cancel.token;
    let res = 0, enc = 0, cpy = 0, decoded = false, result: Result<void> = fail('BACKEND_FAILED');
    let dl: (() => void) | undefined, dec: (() => void) | undefined;
    try {
      dl = await this.#dl.take(tok); if (!dl) { result = fail('CANCELLED'); return; }
      const ratio = this.#limits.sampleRateHz / e.spec.sampleRateHz;
      const nomPcm = Math.floor(e.spec.frames * ratio) * e.spec.channels * 4;
      const est = (Math.ceil(e.spec.frames * ratio) + 2) * e.spec.channels * 4;
      if (!Number.isSafeInteger(est) || !Number.isSafeInteger(e.spec.bytes * 3) || this.#enc + this.#cpy + e.spec.bytes * 3 > this.#limits.encodedBytes || !this.#room(est) || !this.#room(nomPcm, true)) { result = fail('BUDGET_EXCEEDED'); return; }
      res = est; enc = e.spec.bytes; cpy = enc * 2;
      this.#res += res; this.#enc += enc; this.#cpy += cpy;
      this.#peakPcm = Math.max(this.#peakPcm, this.#pcm + this.#res); this.#peakEnc = Math.max(this.#peakEnc, this.#enc + this.#cpy);
      const bytes = await this.#assets.read(e.spec.url, enc, tok);
      dl(); dl = undefined;
      if (tok.cancelled || this.#disposed) { result = fail('CANCELLED'); return; }
      if (bytes.byteLength !== enc || (this.#verify && !await this.#verify(bytes, e.spec.targetHash))) { result = fail('LOAD_FAILED'); return; }
      dec = await this.#dec.take(tok); if (!dec) { result = fail('CANCELLED'); return; }
      const out = await runHostTask(() => this.#backend.decode(e.pid, bytes, e.spec.mime));
      if (!out.ok) { result = out; return; }
      decoded = true;
      const meta = out.value;
      this.#overshoot = Math.max(this.#overshoot, meta.pcmBytes - est);
      if (Number.isFinite(meta.pcmBytes) && meta.pcmBytes > 0) this.#peakPcm = Math.max(this.#peakPcm, this.#pcm + this.#res - res + meta.pcmBytes);
      if (this.#disposed || tok.cancelled || !job.waiters.size) { result = fail('CANCELLED'); return; }
      const exp = Math.round(e.spec.frames * ratio);
      const tol = (e.spec.codec === 'pcm' && e.spec.sampleRateHz === this.#limits.sampleRateHz) ? 2 : Math.max(16, Math.ceil(this.#limits.sampleRateHz * 0.005));
      if (!Number.isSafeInteger(meta.frames) || meta.frames <= 0 || !Number.isSafeInteger(meta.pcmBytes) || meta.pcmBytes <= 0 || meta.channels !== e.spec.channels || meta.sampleRateHz !== this.#limits.sampleRateHz || Math.abs(meta.frames - exp) > tol || meta.pcmBytes !== meta.frames * meta.channels * 4) { result = fail('DECODE_FAILED'); return; }
      this.#res -= res; res = 0;
      if (!this.#room(meta.pcmBytes) || !this.#room(meta.pcmBytes, true)) { result = fail('BUDGET_EXCEEDED'); return; }
      const reg = this.#registry.registerAsset(e.pid, meta); if (!reg.ok) { result = reg; return; }
      e.meta = { ...meta }; this.#pcm += meta.pcmBytes; this.#touch(e); decoded = false;
      this.#peakPcm = Math.max(this.#peakPcm, this.#pcm + this.#res); result = good();
    } catch (error) {
      const codes = ['CANCELLED', 'LOAD_FAILED', 'BUDGET_EXCEEDED', 'INVALID_ARGUMENT'] as const;
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      result = fail(tok.cancelled ? 'CANCELLED' : codes.find((c) => c === code) ?? 'BACKEND_FAILED');
    } finally {
      if (decoded) { try { this.#backend.releaseAsset(e.pid); } catch { result = fail('BACKEND_FAILED'); } }
      dec?.(); dl?.(); this.#res -= res; this.#enc -= enc; this.#cpy -= cpy; delete e.job;
      for (const w of job.waiters.values()) { this.#pending--; w.off(); w.res(this.#disposed ? fail('DISPOSED') : result.ok ? this.#lease(e, w.tok, w.held) : result); }
      job.waiters.clear(); this.trim();
    }
  }
  #pin(id: Id, field: 'bp' | 'av'): Result<() => void> {
    if (this.#disposed) return fail('DISPOSED');
    const e = this.#aliases.get(id); if (!e?.meta) return fail('ASSET_NOT_READY');
    e[field]++; this.#touch(e); let rel = false;
    return { ok: true, value: () => { if (rel) return; rel = true; e[field]--; this.#touch(e); this.trim(); } };
  }
  pinBank(id: Id): Result<() => void> { return this.#pin(id, 'bp'); }
  retainVoice(id: Id): Result<() => void> { return this.#pin(id, 'av'); }
  inspect() {
    let bankPins = 0, preparePins = 0, activeVoices = 0, pendingCount = 0, decoded = 0;
    for (const e of this.#entries.values()) { bankPins += e.bp; preparePins += e.pp; activeVoices += e.av; pendingCount += e.job?.waiters.size ?? 0; if (e.meta) decoded++; }
    return { assets: this.#aliases.size, uniqueAssets: this.#entries.size, decoded, steadyPcm: this.#pcm, reservedPcm: this.#res, peakManagedPcm: this.#peakPcm, inflightEncoded: this.#enc, copyBytes: this.#cpy, encodedCache: 0, peakEncodedWithCopies: this.#peakEnc, observedDecodeOvershootBytes: this.#overshoot, bankPins, preparePins, activeVoices, pendingCount, pendingTasks: this.#jobs.size, download: this.#dl.inspect(), decode: this.#dec.inspect(), browserInternalOverhead: 'UNOBSERVABLE' as const };
  }
  cancelAll(): void {
    if (this.#disposed) return; this.#disposed = true;
    for (const e of this.#entries.values()) if (e.job) {
      for (const w of e.job.waiters.values()) { this.#pending--; w.off(); w.res(fail('DISPOSED')); }
      e.job.waiters.clear(); e.job.cancel.cancel();
    }
    for (const r of this.#leases.values()) r(); this.#leases.clear();
  }
  dispose(): Promise<Result<void>> {
    if (this.#disposal) return this.#disposal;
    this.cancelAll();
    this.#disposal = (async () => {
      await Promise.all(this.#jobs);
      if ([...this.#entries.values()].some((e) => e.av)) return fail('BACKEND_FAILED');
      for (const e of this.#entries.values()) { e.bp = 0; if (e.meta) { this.#registry.unregisterAsset(e.pid); try { this.#backend.releaseAsset(e.pid); } catch { return fail('BACKEND_FAILED'); } this.#pcm -= e.meta.pcmBytes; delete e.meta; } }
      this.#aliases.clear(); this.#entries.clear(); return good();
    })();
    return this.#disposal;
  }
}
