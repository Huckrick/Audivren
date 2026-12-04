import type { Result } from '@audivren/contracts';
import { PlanError } from '@audivren/runtime-core';
import { WebSpatialAudio } from '@audivren/backend-web/spatial';
import { assembleMediaRuntime } from './standard-media.js';
import type { MediaAudioRuntimeOptions } from './standard-media.js';
import { attachSpatial } from './attach-spatial.js';
export interface SpatialMediaAudioRuntimeOptions extends Omit<MediaAudioRuntimeOptions, 'spatial'> { maxHrtfVoices?: number }
function assemble(options: SpatialMediaAudioRuntimeOptions) {
  let spatial!: WebSpatialAudio;
  const { runtime, engine, backend } = assembleMediaRuntime({ ...options, spatial: (context) => { spatial = new WebSpatialAudio(context, options.maxHrtfVoices ?? 8); return spatial; } });
  return attachSpatial(runtime, engine, backend, spatial);
}
export type SpatialMediaAudioRuntime = ReturnType<typeof assemble>;
export function createSpatialMediaAudioRuntime(options: SpatialMediaAudioRuntimeOptions): Result<SpatialMediaAudioRuntime> { try { return { ok: true, value: assemble(options) }; } catch (e) { return { ok: false, error: { code: e instanceof PlanError ? e.code : 'INVALID_ARGUMENT' } }; } }
