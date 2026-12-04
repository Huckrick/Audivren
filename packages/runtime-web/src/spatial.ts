import { WebSpatialAudio } from '@audivren/backend-web/spatial';
import { assembleBufferRuntime } from './assemble.js';
import type { BufferRuntimeOptions } from './assemble.js';
import { attachSpatial } from './attach-spatial.js';
export interface SpatialRuntimeOptions extends Omit<BufferRuntimeOptions, 'spatial'> { maxHrtfVoices?: number }
export function createSpatialRuntime(options: SpatialRuntimeOptions = {}) {
  let spatial!: WebSpatialAudio;
  const { runtime, engine, backend } = assembleBufferRuntime({ ...options, spatial: (context) => { spatial = new WebSpatialAudio(context, options.maxHrtfVoices ?? 8); return spatial; } });
  return attachSpatial(runtime, engine, backend, spatial);
}
export type SpatialRuntime = ReturnType<typeof createSpatialRuntime>;
