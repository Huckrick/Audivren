import type { Pose } from '@audivren/contracts';
import { SpatialScene } from '@audivren/runtime-core';

export interface SourceDirection { azimuth: number; elevation: number }

export const CENTER_SOURCE: SourceDirection = { azimuth: 0, elevation: 0 };
export const RESET_SCENE_POSE = { x: 0, y: 0.5, z: -1, yawDeg: 0 };
export const SCENE_ATTENUATION = { refDistance: 1, maxDistance: 30, rolloff: 1 };

export function listenerPose(yawDeg: number): Pose {
  const yaw = yawDeg * Math.PI / 180;
  return { position: [0, RESET_SCENE_POSE.y, 0], forward: [Math.sin(yaw), 0, -Math.cos(yaw)], up: [0, 1, 0] };
}

export function sceneDistance(x: number, y: number, z: number): number {
  return Math.hypot(x, y - RESET_SCENE_POSE.y, z);
}

export function sourcePosition(direction: SourceDirection): Pose['position'] {
  const azimuth = direction.azimuth * Math.PI / 180;
  const elevation = direction.elevation * Math.PI / 180;
  const horizontal = Math.cos(elevation);
  return [Math.sin(azimuth) * horizontal, RESET_SCENE_POSE.y + Math.sin(elevation), -Math.cos(azimuth) * horizontal];
}

// The inverse-distance equation belongs to SpatialScene. Sample that same curve for the
// Studio gain node and the graph, independently of the Web Audio panner.
const curveScene = new SpatialScene();
curveScene.add(1, { ...SCENE_ATTENUATION, model: 'equalpower' });
export function sceneDistanceGain(distance: number): number {
  curveScene.setEmitter(1, { position: [distance, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] });
  return curveScene.attenuation(1);
}
