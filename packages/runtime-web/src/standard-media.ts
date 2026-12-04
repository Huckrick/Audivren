import type { Result } from '@audivren/contracts';
import { MediaEventEngine, MediaResources, PlanError } from '@audivren/runtime-core';
import { WebMediaBackend } from '@audivren/backend-web/media';
import type { MediaOptions } from '@audivren/backend-web/media';
import { assetRoot, resolveAssetURL } from '@audivren/host-web';
import { assembleAudioRuntime } from './standard.js';
import type { AudioRuntimeOptions, RuntimeComposition, StandardEngine } from './standard.js';
export interface MediaAudioRuntimeOptions extends AudioRuntimeOptions { media?: Omit<MediaOptions, 'busId'>; resolveMediaURL?: (relative: string) => string }
export function assembleMediaRuntime(options: MediaAudioRuntimeOptions) {
  let media!: WebMediaBackend, mediaResources!: MediaResources;
  const composition: RuntimeComposition = {
    reserveVoices: 1,
    create(c) {
      const root = options.resolveMediaURL ? undefined : assetRoot(options.baseUrl ?? './');
      const musicBus = c.program.buses.find((b) => b.name === 'Music') ?? c.program.buses.find((b) => b.parentId === null)!;
      media = new WebMediaBackend(c.backend, c.provider, c.scheduler, c.program.mediaSpecs.map((a) => ({ ...a, durationSec: a.frames / a.sampleRateHz, resolvedUrl: options.resolveMediaURL?.(a.url) ?? resolveAssetURL(root!, a.url).href })), { mode: 'direct', ...options.media, busId: musicBus.id });
      mediaResources = new MediaResources(media, c.program.mediaSpecs, c.scheduler, c.ttlMs);
      const mediaEngine = new MediaEventEngine(c.program, media, mediaResources, c.engine.parameters, c.backend.clock, c.scheduler, c.allocateInstance, (id, value, instanceId, kind) => kind === 'rtpc' ? c.engine.setRTPC(id, value as number, { instanceId }) : c.engine.setSwitch(id, value as string, { instanceId }));
      let disposal: Promise<Result<void>> | undefined;
      const engine: StandardEngine = {
        postEvent: (id, options) => mediaEngine.hasEvent(id) ? mediaEngine.postEvent(id, options) : c.engine.postEvent(id, options),
        setRTPC: (id, value, scope) => c.engine.setRTPC(id, value, scope), setSwitch: (id, value, scope) => c.engine.setSwitch(id, value, scope), setState: (id, value) => c.engine.setState(id, value), resetSequence: (id, emitter) => c.engine.resetSequence(id, emitter),
        stopEmitter(id) { mediaEngine.stopEmitter(id); c.engine.stopEmitter(id); }, stopOwner(id, fade = 0) { mediaEngine.stopOwner(id, fade); c.engine.stopOwner(id, fade); }, ownerInstances: (id) => c.engine.ownerInstances(id) + mediaEngine.ownerInstances(id),
        inspect() { const b = c.engine.inspect(), m = mediaEngine.inspect(); return { ...b, instances: b.instances + m.instances, logicalVoices: b.logicalVoices + m.logicalVoices, physicalVoices: b.physicalVoices + m.physicalVoices, paused: b.paused + m.paused, errors: [...b.errors, ...m.errors] }; },
        dispose() { if (disposal) return disposal; disposal = (async () => { const a = await mediaEngine.dispose(), b = await c.engine.dispose(); return !a.ok ? a : b; })(); return disposal; },
      };
      const domain = {
        physicalId: (id: number) => mediaResources.has(id) ? mediaResources.physicalId(id) : c.resources.physicalId(id),
        prepare: (id: number, token: import('@audivren/contracts').CancelToken) => mediaResources.has(id) ? mediaResources.prepare(id, token) : c.resources.prepare(id, token),
        prepareUntilReleased: (id: number, token: import('@audivren/contracts').CancelToken) => mediaResources.has(id) ? mediaResources.prepare(id, token, true) : c.resources.prepareUntilReleased(id, token),
        pinBank: (id: number) => mediaResources.has(id) ? { ok: false as const, error: { code: 'UNSUPPORTED_FEATURE' as const } } : c.resources.pinBank(id),
      };
      return { engine, resources: domain, hasInstance: (id) => mediaEngine.hasInstance(id), validateParameters: () => mediaEngine.validateParameters(), cancelAll: () => mediaResources.cancelAll(), disposeResources: () => mediaResources.dispose(), inspect: () => ({ media: media.inspect(), resources: mediaResources.inspect(), engine: mediaEngine.inspect() }) };
    },
  };
  const assembly = assembleAudioRuntime(options, composition), { runtime } = assembly;
  const inspect = () => ({ ...runtime.inspect(), media: media.inspect(), mediaResources: mediaResources.inspect() });
  return { ...assembly, runtime: { ...runtime, inspect } };
}
export type MediaAudioRuntime = ReturnType<typeof assembleMediaRuntime>['runtime'];
export function createMediaAudioRuntime(options: MediaAudioRuntimeOptions): Result<MediaAudioRuntime> { try { return { ok: true, value: assembleMediaRuntime(options).runtime }; } catch (e) { return { ok: false, error: { code: e instanceof PlanError ? e.code : 'INVALID_ARGUMENT' } }; } }
