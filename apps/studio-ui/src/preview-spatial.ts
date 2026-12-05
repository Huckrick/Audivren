import type { EmitterConfig, Pose } from '@audivren/contracts';
import { SpatialScene } from '@audivren/runtime-core';

export interface SourceDirection { azimuth: number; elevation: number }
export type Coverage = 'sphere' | 'upper' | 'lower';
export interface SpatialAuditionState {
  x: number;
  y: number;
  z: number;
  listenerX: number;
  listenerY: number;
  listenerZ: number;
  yawDeg: number;
  model: EmitterConfig['model'];
  loop: boolean;
  refDistance: number;
  maxDistance: number;
  rolloff: number;
  coverage: Coverage;
}

export const CENTER_SOURCE: SourceDirection = { azimuth: 0, elevation: 0 };
export const RESET_SCENE_POSE = { x: 0, y: 0.5, z: -1, listenerX: 0, listenerY: 0.5, listenerZ: 0, yawDeg: 0 };
export const SCENE_ATTENUATION = { refDistance: 1, maxDistance: 30, rolloff: 1 };
export const DEFAULT_SPATIAL_PREVIEW: SpatialAuditionState = {
  ...RESET_SCENE_POSE, ...SCENE_ATTENUATION, model: 'hrtf', coverage: 'sphere', loop: true,
};

export function listenerPose(spatial: Pick<SpatialAuditionState, 'yawDeg' | 'listenerX' | 'listenerY' | 'listenerZ'>): Pose {
  const yaw = spatial.yawDeg * Math.PI / 180;
  return { position: [spatial.listenerX, spatial.listenerY, spatial.listenerZ], forward: [Math.sin(yaw), 0, -Math.cos(yaw)], up: [0, 1, 0] };
}

export function emitterPose(spatial: SpatialAuditionState): Pose {
  const position = [spatial.x, spatial.y, spatial.z] as const;
  if (spatial.coverage === 'sphere') return { position, forward: [0, 0, -1], up: [0, 1, 0] };
  return { position, forward: [0, spatial.coverage === 'upper' ? 1 : -1, 0], up: [0, 0, -1] };
}

export function emitterConfig(spatial: SpatialAuditionState): EmitterConfig {
  const { model, refDistance, maxDistance, rolloff, coverage } = spatial;
  return {
    model, refDistance, maxDistance, rolloff,
    ...(coverage === 'sphere' ? {} : { cone: { innerDegrees: 180, outerDegrees: 180.01, outerGainDb: -120 } }),
  };
}

export function sameEmitterConfig(a: SpatialAuditionState, b: SpatialAuditionState): boolean {
  return a.model === b.model && a.refDistance === b.refDistance && a.maxDistance === b.maxDistance &&
    a.rolloff === b.rolloff && a.coverage === b.coverage;
}

export function sceneDistance(spatial: SpatialAuditionState): number {
  return Math.hypot(spatial.x - spatial.listenerX, spatial.y - spatial.listenerY, spatial.z - spatial.listenerZ);
}

export function sourcePosition(direction: SourceDirection): Pose['position'] {
  const azimuth = direction.azimuth * Math.PI / 180;
  const elevation = direction.elevation * Math.PI / 180;
  const horizontal = Math.cos(elevation);
  return [Math.sin(azimuth) * horizontal, RESET_SCENE_POSE.y + Math.sin(elevation), -Math.cos(azimuth) * horizontal];
}

/** Studio uses the same distance and directional gain as the Runtime. */
export function scenePreviewGain(spatial: SpatialAuditionState): number {
  const scene = new SpatialScene();
  scene.add(1, emitterConfig(spatial));
  scene.setListener(listenerPose(spatial));
  scene.setEmitter(1, emitterPose(spatial));
  return scene.attenuation(1);
}

export function sceneDistanceCurve(spatial: SpatialAuditionState, limit: number): number[] {
  const scene = new SpatialScene();
  scene.add(1, emitterConfig({ ...spatial, coverage: 'sphere' }));
  return Array.from({ length: 81 }, (_, i) => {
    scene.setEmitter(1, { position: [i * limit / 80, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] });
    return scene.attenuation(1);
  });
}
