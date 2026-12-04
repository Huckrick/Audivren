import type { Result } from '@audivren/contracts';
import { PlanError } from '@audivren/runtime-core';
import { WebSpatialAudio } from '@audivren/backend-web/spatial';
import { assembleAudioRuntime } from './standard.js';
import type { AudioRuntimeOptions } from './standard.js';
import { attachSpatial } from './attach-spatial.js';
export interface SpatialAudioRuntimeOptions extends Omit<AudioRuntimeOptions, 'spatial'> { maxHrtfVoices?: number }
function assemble(options: SpatialAudioRuntimeOptions) {
  let spatial!: WebSpatialAudio;
  const { runtime, engine, backend } = assembleAudioRuntime({ ...options, spatial: (context) => { spatial = new WebSpatialAudio(context, options.maxHrtfVoices ?? 8); return spatial; } });
  return attachSpatial(runtime, engine, backend, spatial);
}
export type SpatialAudioRuntime = ReturnType<typeof assemble>;
export function createSpatialAudioRuntime(options: SpatialAudioRuntimeOptions): Result<SpatialAudioRuntime> { try { return { ok: true, value: assemble(options) }; } catch (e) { return { ok: false, error: { code: e instanceof PlanError ? e.code : 'INVALID_ARGUMENT' } }; } }
