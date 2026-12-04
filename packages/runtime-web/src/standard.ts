import type { AssetProvider, CancelToken, Id, ParameterScope, Result, RuntimeBank, RuntimeManifest, Scheduler, StandardPostOptions } from '@audivren/contracts';
import { BankManager, CancellationSource, EventEngine, PlanError, ResourceManager, fail, good, pFail, runHostTask, validateRuntimeProgram } from '@audivren/runtime-core';
import type { BankResources, ResourceLimits, RuntimeProgram } from '@audivren/runtime-core';
import { WebAudioBackend } from '@audivren/backend-web';
import type { WebAudioOptions } from '@audivren/backend-web';
import { WebVoiceFilters } from '@audivren/backend-web/filters';
import { FetchAssetProvider, WebScheduler, readRuntimeDocuments } from '@audivren/host-web';
export interface AudioRuntimeOptions extends WebAudioOptions {
  manifest: RuntimeManifest; banks: RuntimeBank[]; baseUrl?: string; assets?: AssetProvider; scheduler?: Scheduler;
  limits?: Partial<Omit<ResourceLimits, 'sampleRateHz'>>; tailVoices?: number; seed?: number; verifyAssetHash?: boolean;
}
export type StandardEngine = Pick<EventEngine, 'postEvent' | 'setRTPC' | 'setState' | 'setSwitch' | 'resetSequence' | 'stopEmitter' | 'stopOwner' | 'ownerInstances' | 'inspect' | 'dispose'>;
export interface RuntimeComposition {
  reserveVoices: number;
  create(context: { program: RuntimeProgram; backend: WebAudioBackend; scheduler: Scheduler; provider: AssetProvider; resources: ResourceManager; engine: EventEngine; allocateInstance(): Id; ttlMs: number }): {
    engine: StandardEngine; resources: BankResources; hasInstance(id: Id): boolean; validateParameters(): Result<void>; cancelAll(): void; disposeResources(): Promise<Result<void>>; inspect(): object;
  };
}
export function assembleAudioRuntime(options: AudioRuntimeOptions, composition?: RuntimeComposition) {
  const program = validateRuntimeProgram(options.manifest, options.banks, !!composition);
  const scheduler = options.scheduler ?? new WebScheduler(), provider = options.assets ?? new FetchAssetProvider(options.baseUrl ?? './');
  const logical = options.maxVoices ?? 32, tails = options.tailVoices ?? 8;
  if (!Number.isInteger(logical) || logical < 1 || logical > 256 || !Number.isInteger(tails) || tails < 0 || tails > 32 || (program.manifest.requiredFeatures.includes('spatial') && !options.spatial)) throw new PlanError('INVALID_ARGUMENT');
  const configured = { steadyPcmBytes: 67108864, peakPcmBytes: 83886080, encodedBytes: 16777216, idleCacheBytes: 8388608, downloads: 4, decodes: 2, leaseTtlMs: 30000, ...options.limits };
  const bufferLimit = logical - (composition?.reserveVoices ?? 0); if (bufferLimit < 1 && program.bufferSpecs.length) throw new PlanError('INVALID_ARGUMENT');
  const backend = new WebAudioBackend(scheduler, { ...options, maxVoices: Math.min(256, Math.max(1, bufferLimit) + tails), ...(program.usesFilter && !options.filters ? { filters: (context) => new WebVoiceFilters(context) } : {}) });
  let resources: ResourceManager | undefined, bufferEngine: EventEngine | undefined, extra: ReturnType<RuntimeComposition['create']> | undefined, engine: StandardEngine | undefined;
  let banks: BankManager<import('@audivren/contracts').StandardEventHandle>;
  const assert = (r: Result<void>) => { if (!r.ok) throw new PlanError(r.error.code); };
  try {
    const limits = { ...configured, sampleRateHz: backend.context.sampleRate };
    const verify = options.verifyAssetHash === false ? undefined : async (bytes: Uint8Array, expected: string) => {
      const view = bytes.buffer instanceof ArrayBuffer ? bytes as Uint8Array<ArrayBuffer> : new Uint8Array(bytes);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', view)), (n) => n.toString(16).padStart(2, '0')).join('') === expected;
    };
    resources = new ResourceManager(backend, provider, scheduler, limits, { registerAsset: (id, meta) => bufferEngine!.registerAsset(id, meta), unregisterAsset: (id) => bufferEngine!.unregisterAsset(id) }, verify);
    let instanceCounter = 0; const allocateInstance = () => ++instanceCounter;
    bufferEngine = new EventEngine({ ...program, mediaSpecs: [] }, backend, scheduler, resources, { maxVoices: Math.max(1, bufferLimit), allocateInstance, hasExternalInstance: (id) => extra?.hasInstance(id) ?? false, validateExternalParameters: () => extra?.validateParameters() ?? good(), ...(options.seed === undefined ? {} : { seed: options.seed }) });
    engine = bufferEngine;
    for (const b of program.buses) { assert(backend.createBus(b.id, b.parentId)); backend.setBusGain(b.id, b.mute ? -120 : b.gainDb, backend.clock.nowSec(), 0); }
    for (const a of program.bufferSpecs) assert(resources.register(a));
    extra = composition?.create({ program, backend, scheduler, provider, resources, engine: bufferEngine, allocateInstance, ttlMs: limits.leaseTtlMs });
    engine = extra?.engine ?? bufferEngine;
    banks = new BankManager(program.bankPlan, extra?.resources ?? resources, engine, scheduler, limits.sampleRateHz, limits.leaseTtlMs);
  } catch (e) { void engine?.dispose(); void resources?.dispose(); void extra?.disposeResources(); if (!engine) void backend.dispose(); throw e instanceof PlanError ? e : new PlanError('INVALID_ARGUMENT'); }
  const activeEngine = engine, activeResources = resources;
  const eventNames = new Map(program.manifest.events.map((e) => [e.uniqueName, e.id])), parameterNames = new Map(program.manifest.params.map((p) => [p.name, p.id]));
  const bankNames = new Map(program.manifest.banks.flatMap((b) => typeof b.name === 'string' ? [[b.name, b.id] as const] : []));
  const resolve = (value: Id | string, names: Map<string, Id>) => typeof value === 'number' ? value : names.get(value) ?? 0;
  const lifetime = new CancellationSource(); let disposed = false, disposal: Promise<Result<void>> | undefined, contextListener = true;
  const contextClosed = () => { if (backend.clock.state() === 'closed') void runtime.dispose(); };
  const closed = () => disposed || backend.clock.state() === 'closed';
  const guard = <T>(fn: () => Result<T>): Result<T> => closed() ? fail('DISPOSED') : fn();
  const guardAsync = <T>(fn: () => Promise<Result<T>>): Promise<Result<T>> => closed() ? pFail('DISPOSED') : fn();
  const runtime = {
    unlock: () => runHostTask(() => backend.unlock()),
    loadBank: (id: Id | string) => guardAsync(() => banks.loadBank(resolve(id, bankNames))),
    unloadBank: (id: Id | string) => guardAsync(() => banks.unloadBank(resolve(id, bankNames))),
    prepareEvent: (id: Id | string, token: CancelToken = lifetime.token, bankId?: Id) => guardAsync(() => banks.prepareEvent(resolve(id, eventNames), token, bankId)),
    postEvent: (id: Id | string, opts?: StandardPostOptions & { bankId?: Id }) => guard(() => banks.postEvent(resolve(id, eventNames), opts)),
    setRTPC: (id: Id | string, value: number, scope?: ParameterScope) => guard(() => activeEngine.setRTPC(resolve(id, parameterNames), value, scope)),
    setSwitch: (id: Id | string, value: string, scope?: ParameterScope) => guard(() => activeEngine.setSwitch(resolve(id, parameterNames), value, scope)),
    setState: (id: Id | string, value: string) => guard(() => activeEngine.setState(resolve(id, parameterNames), value)),
    resetSequence: (id?: Id, emitter?: Id) => guard(() => activeEngine.resetSequence(id, emitter)),
    setBusVolume: (id: Id, db: number, rampMs = 20): Result<void> => guard(() => { try { backend.setBusGain(id, db, backend.clock.nowSec(), rampMs); return good(); } catch { return fail('INVALID_ARGUMENT'); } }),
    setUserVolume: (db: number, rampMs = 20) => backend.setUserGain(db, rampMs),
    removeEmitter: (id: Id) => activeEngine.stopEmitter(id),
    trimIdle: () => activeResources.trim(true),
    inspect: () => ({ buildId: program.manifest.buildId, engine: activeEngine.inspect(), resources: activeResources.inspect(), banks: banks.inspect(), backend: backend.inspect(), filters: backend.filterControl?.inspect().filters ?? 0, lifecycleListeners: contextListener ? 1 : 0, ...(extra ? { optional: extra.inspect() } : {}) }),
    dispose(): Promise<Result<void>> {
      if (disposal) return disposal; disposed = true; backend.context.removeEventListener('statechange', contextClosed); contextListener = false;
      lifetime.cancel(); banks.cancelAll(); activeResources.cancelAll(); extra?.cancelAll();
      return (disposal = (async () => {
        for (const r of [await activeEngine.dispose(), await banks.dispose(), await activeResources.dispose(), await extra?.disposeResources()]) if (r && !r.ok) return r;
        return good();
      })());
    },
  };
  backend.context.addEventListener('statechange', contextClosed);
  return { runtime, engine: activeEngine, backend, resources: activeResources, banks, program };
}
export type AudioRuntime = ReturnType<typeof assembleAudioRuntime>['runtime'];
export function createAudioRuntime(options: AudioRuntimeOptions): Result<AudioRuntime> { try { return { ok: true, value: assembleAudioRuntime(options).runtime }; } catch (e) { return fail(e instanceof PlanError ? e.code : 'INVALID_ARGUMENT'); } }
/** Metadata fetch is explicit and precedes AudioContext construction. */
export async function loadAudioRuntime(baseUrl: string, token: CancelToken, options: Omit<AudioRuntimeOptions, 'manifest' | 'banks' | 'baseUrl'> = {}): Promise<Result<AudioRuntime>> {
  try { const provider = options.assets ?? new FetchAssetProvider(baseUrl), documents = await readRuntimeDocuments(provider, 'manifest.json', token); return documents.ok ? createAudioRuntime({ ...options, ...documents.value, assets: provider, baseUrl }) : documents; } catch { return fail('LOAD_FAILED'); }
}
