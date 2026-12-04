import type { AssetProvider, CancelToken, Id, Result, RuntimeBank, RuntimeManifest, Scheduler } from '@audivren/contracts';
import { BufferEngine, CancellationSource, M0Banks, PlanError, ResourceManager, runHostTask, validateM0Plan } from '@audivren/runtime-core';
import type { ResourceLimits } from '@audivren/runtime-core';
import { WebAudioBackend } from '@audivren/backend-web';
import type { WebAudioOptions } from '@audivren/backend-web';
import { FetchAssetProvider, WebScheduler } from '@audivren/host-web';

export interface ManagedRuntimeOptions extends WebAudioOptions {
  manifest: RuntimeManifest; banks: RuntimeBank[];
  baseUrl?: string; assets?: AssetProvider; scheduler?: Scheduler;
  limits?: Partial<Omit<ResourceLimits, 'sampleRateHz'>>; verifyAssetHash?: boolean;
}
/** Internal assembly also supports the separately imported spatial extension. */
export function assembleManagedRuntime(options: ManagedRuntimeOptions) {
  const plan = validateM0Plan(options.manifest, options.banks);
  const scheduler = options.scheduler ?? new WebScheduler();
  const provider = options.assets ?? new FetchAssetProvider(options.baseUrl ?? './');
  const defaults = { steadyPcmBytes: 64 * 1024 * 1024, peakPcmBytes: 80 * 1024 * 1024, encodedBytes: 16 * 1024 * 1024, idleCacheBytes: 8 * 1024 * 1024, downloads: 4, decodes: 2, leaseTtlMs: 30000 };
  const configured = { ...defaults, ...options.limits };
  const values = Object.values(configured);
  if (!values.every((n) => Number.isSafeInteger(n) && n >= 0) || configured.steadyPcmBytes < 1 || configured.peakPcmBytes < configured.steadyPcmBytes || configured.encodedBytes < 1 || configured.downloads < 1 || configured.decodes < 1 || configured.leaseTtlMs < 1) throw new PlanError('INVALID_ARGUMENT');
  const backend = new WebAudioBackend(scheduler, options);
  const limits = { ...configured, sampleRateHz: backend.context.sampleRate };
  const verify = options.verifyAssetHash === false ? undefined : async (bytes: Uint8Array, hash: string) => {
    const view = bytes.buffer instanceof ArrayBuffer ? bytes as Uint8Array<ArrayBuffer> : new Uint8Array(bytes);
    const digest = await crypto.subtle.digest('SHA-256', view);
    return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('') === hash;
  };
  const resources: ResourceManager = new ResourceManager(backend, provider, scheduler, limits, { registerAsset: (id, meta) => engine.registerAsset(id, meta), unregisterAsset: (id) => engine.unregisterAsset(id) }, verify);
  const engine: BufferEngine = new BufferEngine(backend, scheduler, true, resources);
  const assert = (result: Result<void>) => { if (!result.ok) throw new PlanError(result.error.code); };
  try {
    for (const [id, parent] of [[1, null], [2, 1], [3, 1], [4, 1]] as const) { assert(backend.createBus(id, parent)); assert(engine.registerBus(id)); }
    for (const b of plan.busGains) backend.setBusGain(b.id, b.mute ? -120 : b.gainDb, backend.clock.nowSec(), 0);
    for (const spec of plan.assets) assert(resources.register(spec));
    for (const event of plan.events) assert(engine.defineEvent({ ...event, assetId: resources.physicalId(event.assetId)! }));
  } catch (error) { void engine.dispose(); void resources.dispose(); throw error; }
  const banks = new M0Banks(plan, resources, engine, scheduler, limits.sampleRateHz, limits.leaseTtlMs);
  const lifetime = new CancellationSource();
  let disposed = false; let disposal: Promise<Result<void>> | undefined;
  const closed = () => disposed || backend.clock.state() === 'closed';
  const ended = (): Result<never> => ({ ok: false, error: { code: 'DISPOSED' } });
  const runtime = {
    unlock: () => runHostTask(() => backend.unlock()),
    loadBank: (id: Id) => closed() ? Promise.resolve(ended()) : banks.loadBank(id),
    unloadBank: (id: Id) => closed() ? Promise.resolve(ended()) : banks.unloadBank(id),
    prepareEvent: (id: Id, token: CancelToken = lifetime.token, bankId?: Id) => closed() ? Promise.resolve(ended()) : banks.prepareEvent(id, token, bankId),
    postEvent: (id: Id, options?: { bankId?: Id; emitterId?: Id }) => closed() ? ended() : banks.postEvent(id, options),
    setBusVolume(id: Id, db: number, rampMs = 20): Result<void> {
      if (disposed || backend.clock.state() === 'closed') return { ok: false, error: { code: 'DISPOSED' } };
      try { backend.setBusGain(id, db, backend.clock.nowSec(), rampMs); return { ok: true, value: undefined }; } catch { return { ok: false, error: { code: 'INVALID_ARGUMENT' } }; }
    },
    setUserVolume: (db: number, rampMs = 20) => backend.setUserGain(db, rampMs),
    trimIdle: () => resources.trim(true),
    inspect: () => ({ buildId: plan.buildId, engine: engine.inspect(), backend: backend.inspect(), resources: resources.inspect(), banks: banks.inspect() }),
    dispose(): Promise<Result<void>> {
      if (disposal) return disposal;
      disposed = true; lifetime.cancel(); banks.cancelAll(); resources.cancelAll();
      disposal = (async () => {
        const stopped = await engine.dispose(); const unloaded = await banks.dispose(); const released = await resources.dispose();
        return !stopped.ok ? stopped : !unloaded.ok ? unloaded : released;
      })(); return disposal;
    },
  };
  return { runtime, engine, backend };
}
export type ManagedRuntime = ReturnType<typeof assembleManagedRuntime>['runtime'];
export function createManagedRuntime(options: ManagedRuntimeOptions): Result<ManagedRuntime> {
  try { return { ok: true, value: assembleManagedRuntime(options).runtime }; }
  catch (error) { return { ok: false, error: { code: error instanceof PlanError ? error.code : 'INVALID_ARGUMENT' } }; }
}
