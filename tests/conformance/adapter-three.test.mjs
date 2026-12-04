import { expect, it, vi } from 'vitest';
import { Object3D, PerspectiveCamera } from 'three';
import { createThreeAdapter } from '../../packages/adapter-three/src/index.ts';
const config = { model: 'equalpower', refDistance: 1, maxDistance: 20, rolloff: 1 };
function setup() {
  let next = 0; const clone = (p) => structuredClone(p);
  const audio = { createEmitter: vi.fn(() => ({ ok: true, value: ++next })), setEmitter: vi.fn((id, p) => ({ ok: true, value: { id, pose: clone(p) } })), setListener: vi.fn((p) => ({ ok: true, value: clone(p) })), removeEmitter: vi.fn() };
  const adapter = createThreeAdapter(audio, { unitsPerMeter: 100 }); return { adapter, audio };
}
it('reads real three parent world matrices and camera -Z, converts units and skips unchanged ticks', () => {
  const { adapter, audio } = setup(); const parent = new Object3D(), child = new Object3D();
  parent.position.set(100, 200, 300); parent.rotation.y = Math.PI / 2; parent.add(child); child.position.set(0, 0, -200);
  const bound = adapter.bindEmitter(child, config); expect(bound.ok).toBe(true);
  const pose = audio.setEmitter.mock.results[0].value.value.pose;
  expect(pose.position[0]).toBeCloseTo(-1); expect(pose.position[1]).toBe(2); expect(pose.position[2]).toBeCloseTo(3);
  expect(pose.forward[0]).toBeCloseTo(-1); expect(pose.forward[2]).toBeCloseTo(0);
  adapter.update(); expect(audio.setEmitter).toHaveBeenCalledTimes(1);
  parent.position.x += 100; adapter.update(); expect(audio.setEmitter).toHaveBeenCalledTimes(2);
  const camera = new PerspectiveCamera(); camera.rotation.y = Math.PI / 2; adapter.bindListener(camera);
  expect(audio.setListener.mock.results[0].value.value.forward[0]).toBeCloseTo(-1);
  bound.value.dispose(); bound.value.dispose(); expect(audio.removeEmitter).toHaveBeenCalledTimes(1); expect(adapter.inspect().emitters).toBe(0);
  adapter.dispose(); adapter.dispose(); expect(adapter.inspect()).toEqual({ listener: 0, emitters: 0 }); expect(adapter.update().ok).toBe(false);
});
it('rolls back rejected binding and rejects invalid units', () => {
  const { adapter, audio } = setup(); audio.setEmitter.mockReturnValue({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
  expect(adapter.bindEmitter(new Object3D(), config).ok).toBe(false); expect(adapter.inspect().emitters).toBe(0); expect(audio.removeEmitter).toHaveBeenCalledTimes(1);
  expect(() => createThreeAdapter(audio, { unitsPerMeter: 0 })).toThrow();
});
it('handles zero-scale three.js objects without producing NaN orientation vectors', () => {
  const { adapter, audio } = setup();
  const collapsed = new Object3D();
  collapsed.scale.set(0, 0, 0);
  collapsed.position.set(100, 0, 0);
  const bound = adapter.bindEmitter(collapsed, config);
  expect(bound.ok).toBe(true);
  const pose = audio.setEmitter.mock.results[0].value.value.pose;
  expect(pose.forward.every(Number.isFinite)).toBe(true);
  expect(pose.up.every(Number.isFinite)).toBe(true);
  expect(pose.forward).toEqual([0, 0, -1]);
  expect(pose.up).toEqual([0, 1, 0]);
  bound.value.dispose();
  adapter.dispose();
});
