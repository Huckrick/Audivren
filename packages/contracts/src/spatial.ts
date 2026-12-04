import type { Id, Pose, Result } from './host.js';
export interface EmitterConfig {
  model: 'equalpower' | 'hrtf';
  refDistance: number;
  maxDistance: number;
  rolloff: number;
  cone?: { innerDegrees: number; outerDegrees: number; outerGainDb: number };
}
/** Public facade only. Attenuation is evaluated by portable Core, never by an adapter. */
export interface SpatialRuntimeControl {
  createEmitter(config: EmitterConfig): Result<Id>;
  setListener(pose: Pose): Result<void>;
  setEmitter(id: Id, pose: Pose): Result<void>;
  removeEmitter(id: Id): void;
}
