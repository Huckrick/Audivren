import type { AudioError, BufferAsset, BufferEvent, CancelToken, DecodedMeta, Id, Result } from '@audivren/contracts';
import { BufferEngine, CancellationSource, runHostTask } from '@audivren/runtime-core';
import { WebAudioBackend } from '@audivren/backend-web';
import type { WebAudioOptions } from '@audivren/backend-web';
import { FetchAssetProvider, WebScheduler } from '@audivren/host-web';
import type { AssetProvider, Scheduler } from '@audivren/contracts';

export interface BufferRuntimeOptions extends WebAudioOptions { baseUrl?: string; assets?: AssetProvider; scheduler?: Scheduler }
const cancelled = (): Result<never> => ({ ok: false, error: { code: 'CANCELLED' } });
/** Actual M0 Buffer path; full authoring/Bank facade is added in its own work packages. */
export function assembleBufferRuntime(options: BufferRuntimeOptions = {}) {
  const scheduler = options.scheduler ?? new WebScheduler();
  const provider = options.assets ?? new FetchAssetProvider(options.baseUrl ?? './');
  const backend = new WebAudioBackend(scheduler, options);
  const engine = new BufferEngine(backend, scheduler);
  const lifetime = new CancellationSource();
  const pending = new Map<Id, { spec: string; cancellation: CancellationSource; waiters: Set<() => void>; promise: Promise<Result<DecodedMeta>> }>();
  const ready = new Map<Id, { spec: string; meta: DecodedMeta }>();
  const jobs = new Set<Promise<void>>();
  let disposed = false; let disposal: Promise<Result<void>> | undefined;
  for (const [id, parent] of [[1, null], [2, 1], [3, 1], [4, 1]] as const) {
    const result = backend.createBus(id, parent); if (!result.ok) throw new Error(`Bus initialization failed: ${result.error.code}`);
    const registered = engine.registerBus(id); if (!registered.ok) throw new Error(`Logical bus initialization failed: ${registered.error.code}`);
  }
  const specKey = (a: BufferAsset) => `${a.id}\0${a.url}\0${a.mime}\0${a.maxBytes}`;
  function prepareBuffer(asset: BufferAsset, token: CancelToken = lifetime.token): Promise<Result<DecodedMeta>> {
    if (disposed || backend.clock.state() === 'closed') return Promise.resolve({ ok: false, error: { code: 'DISPOSED' } });
    if (token.cancelled) return Promise.resolve(cancelled());
    if (asset.id <= 4) return Promise.resolve({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    if (!Number.isInteger(asset.id) || asset.id <= 0 || asset.id > 0xffff_ffff || !Number.isSafeInteger(asset.maxBytes) || asset.maxBytes <= 0) return Promise.resolve({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    const spec = specKey(asset);
    const cached = ready.get(asset.id);
    if (cached) return Promise.resolve(cached.spec === spec ? { ok: true, value: cached.meta } : { ok: false, error: { code: 'INVALID_ARGUMENT' } });
    const attachWaiter = (entry: { cancellation: CancellationSource; waiters: Set<() => void>; promise: Promise<Result<DecodedMeta>> }): Promise<Result<DecodedMeta>> => new Promise((resolve) => {
      let done = false;
      const finish = (r: Result<DecodedMeta>) => { if (done) return; done = true; off(); entry.waiters.delete(onCancel); resolve(r); };
      const onCancel = () => { finish(disposed ? { ok: false, error: { code: 'DISPOSED' } } : cancelled()); if (!entry.waiters.size) entry.cancellation.cancel(); };
      entry.waiters.add(onCancel);
      const off = token.subscribe(onCancel);
      void entry.promise.then(finish);
    });
    const existing = pending.get(asset.id);
    if (existing) {
      if (existing.spec !== spec) return Promise.resolve({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
      if (existing.cancellation.token.cancelled) return Promise.resolve(cancelled());
      return attachWaiter(existing);
    }
    const cancellation = new CancellationSource();
    const offLifetime = lifetime.token.subscribe(() => cancellation.cancel());
    let settle: (result: Result<DecodedMeta>) => void = () => {};
    const promise = new Promise<Result<DecodedMeta>>((resolve) => { settle = resolve; });
    const offCancelled = cancellation.token.subscribe(() => settle(disposed ? { ok: false, error: { code: 'DISPOSED' } } : cancelled()));
    const entry = { spec, cancellation, waiters: new Set<() => void>(), promise };
    pending.set(asset.id, entry);
    const job = (async () => {
      try {
        const bytes = await provider.read(asset.url, asset.maxBytes, cancellation.token);
        if (cancellation.token.cancelled) return;
        const decoded = await runHostTask(() => backend.decode(asset.id, bytes, asset.mime));
        if (disposed || cancellation.token.cancelled) { backend.releaseAsset(asset.id); return; }
        if (!decoded.ok) { settle(decoded); return; }
        const registered = engine.registerAsset(asset.id, decoded.value);
        if (!registered.ok) { backend.releaseAsset(asset.id); settle(registered); return; }
        ready.set(asset.id, { spec, meta: decoded.value }); settle(decoded);
      } catch (error) {
        if (cancellation.token.cancelled) settle(cancelled());
        else {
          const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && ['LOAD_FAILED', 'CANCELLED', 'BUDGET_EXCEEDED', 'INVALID_ARGUMENT'].includes(error.code) ? error.code as AudioError['code'] : 'LOAD_FAILED';
          settle({ ok: false, error: { code } });
        }
      } finally { offLifetime(); offCancelled(); pending.delete(asset.id); }
    })();
    jobs.add(job); void job.finally(() => jobs.delete(job));
    return attachWaiter(entry);
  }
  const runtime = {
    unlock: () => runHostTask(() => backend.unlock()),
    prepareBuffer,
    defineEvent: (event: BufferEvent) => engine.defineEvent(event),
    postEvent: (id: Id, options?: { emitterId?: Id }) => engine.postEvent(id, options),
    setBusVolume(id: Id, db: number, rampMs = 20): Result<void> {
      if (disposed) return { ok: false, error: { code: 'DISPOSED' } };
      try { backend.setBusGain(id, db, backend.clock.nowSec(), rampMs); return { ok: true, value: undefined }; }
      catch { return { ok: false, error: { code: 'INVALID_ARGUMENT' } }; }
    },
    setUserVolume: (db: number, rampMs = 20) => backend.setUserGain(db, rampMs),
    inspect: () => ({ engine: engine.inspect(), backend: backend.inspect(), pendingPreparations: pending.size }),
    dispose(): Promise<Result<void>> {
      if (disposal) return disposal;
      disposed = true; lifetime.cancel();
      disposal = (async () => { const result = await engine.dispose(); await Promise.all(jobs); ready.clear(); return result; })();
      return disposal;
    },
  };
  return { runtime, engine, backend };
}
