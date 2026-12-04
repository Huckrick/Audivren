import { expect, it } from 'vitest';
import { SpatialScene } from '@audivren/runtime-core';
import type { Pose } from '@audivren/contracts';
const config = { model: 'equalpower' as const, refDistance: 1, maxDistance: 20, rolloff: 1 };
const pose = (x: number): Pose => ({ position: [x, 0, 0], forward: [-2, 0, 0], up: [0, 5, 1] });
it('owns inverse distance once, clamps to bounds, and normalizes basis without mutating caller input', () => {
  const scene = new SpatialScene(); expect(scene.add(1, config).ok).toBe(true);
  const input = pose(2); expect(scene.setEmitter(1, input).ok).toBe(true); expect(scene.attenuation(1)).toBe(0.5);
  expect(input.forward).toEqual([-2, 0, 0]); expect(scene.get(1)!.pose.forward).toEqual([-1, 0, 0]);
  scene.setEmitter(1, pose(0)); expect(scene.attenuation(1)).toBe(1);
  scene.setEmitter(1, pose(100)); expect(scene.attenuation(1)).toBe(0.05);
  scene.setListener(pose(98)); expect(scene.attenuation(1)).toBe(0.5);
});
it('uses one cone owner and rejects bad pose/config without corrupting prior state', () => {
  const scene = new SpatialScene(); expect(scene.add(1, { ...config, cone: { innerDegrees: 60, outerDegrees: 120, outerGainDb: -6.020599913 } }).ok).toBe(true);
  scene.setEmitter(1, pose(2)); expect(scene.attenuation(1)).toBe(0.5);
  scene.setEmitter(1, { ...pose(2), forward: [1, 0, 0] }); expect(scene.attenuation(1)).toBeCloseTo(0.25);
  expect(scene.setEmitter(1, { ...pose(4), forward: [0, 0, 0] }).ok).toBe(false); expect(scene.attenuation(1)).toBeCloseTo(0.25);
  expect(scene.add(2, { ...config, rolloff: NaN }).ok).toBe(false);
  expect(scene.setListener({ ...pose(0), up: [-1, 0, 0] }).ok).toBe(false);
  expect(scene.setEmitter(2, pose(0))).toMatchObject({ error: { code: 'UNKNOWN_ID' } });
  scene.clear(); expect([...scene.ids()]).toEqual([]);
});
