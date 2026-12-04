import type { EmitterConfig, Id, Pose, Result, SpatialRuntimeControl } from '@audivren/contracts';
/** Structural subset of host Object3D. No runtime or type dependency on three. */
export interface WorldObject { matrixWorld: { elements: ArrayLike<number> }; updateWorldMatrix(parents: boolean, children: boolean): void }
interface Binding { object: WorldObject; pose: Pose; previous: Float64Array; id?: Id }
const initial = (): Pose => ({ position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] });
export function createThreeAdapter(audio: SpatialRuntimeControl, options: { unitsPerMeter?: number } = {}) {
  const units = options.unitsPerMeter ?? 1;
  if (!Number.isFinite(units) || units <= 0) throw new TypeError('unitsPerMeter must be positive');
  let listener: Binding | undefined; let disposed = false;
  const emitters = new Map<Id, Binding>();
  function binding(object: WorldObject, id?: Id): Binding { return { object, pose: initial(), previous: new Float64Array(9).fill(NaN), ...(id !== undefined ? { id } : {}) }; }
  function updateBinding(b: Binding): Result<void> {
    b.object.updateWorldMatrix(true, false); const m = b.object.matrixWorld.elements;
    const p = b.pose.position as [number, number, number], f = b.pose.forward as [number, number, number], u = b.pose.up as [number, number, number];
    let changed = false;
    for (let i = 0; i < 3; i++) { p[i] = m[12 + i]! / units; f[i] = -m[8 + i]!; u[i] = m[4 + i]!; }
    if (f[0] * f[0] + f[1] * f[1] + f[2] * f[2] === 0) { f[0] = 0; f[1] = 0; f[2] = -1; }
    if (u[0] * u[0] + u[1] * u[1] + u[2] * u[2] === 0) { u[0] = 0; u[1] = 1; u[2] = 0; }
    for (let i = 0; i < 9; i++) { const value = i < 3 ? p[i]! : i < 6 ? f[i - 3]! : u[i - 6]!; if (value !== b.previous[i]) changed = true; }
    if (!changed) return { ok: true, value: undefined };
    const result = b.id === undefined ? audio.setListener(b.pose) : audio.setEmitter(b.id, b.pose);
    if (result.ok) for (let i = 0; i < 9; i++) b.previous[i] = i < 3 ? p[i]! : i < 6 ? f[i - 3]! : u[i - 6]!;
    return result;
  }
  return {
    bindListener(object: WorldObject): Result<void> {
      if (disposed) return { ok: false, error: { code: 'DISPOSED' } };
      const next = binding(object); const result = updateBinding(next); if (result.ok) listener = next; return result;
    },
    unbindListener(): void { listener = undefined; if (!disposed) audio.setListener(initial()); },
    bindEmitter(object: WorldObject, config: EmitterConfig): Result<{ readonly id: Id; dispose(): void }> {
      if (disposed) return { ok: false, error: { code: 'DISPOSED' } };
      const created = audio.createEmitter(config); if (!created.ok) return created;
      const id = created.value; const b = binding(object, id); const result = updateBinding(b);
      if (!result.ok) { audio.removeEmitter(id); return result; }
      emitters.set(id, b);
      return { ok: true, value: { id, dispose() { if (emitters.delete(id)) audio.removeEmitter(id); } } };
    },
    update(): Result<void> {
      if (disposed) return { ok: false, error: { code: 'DISPOSED' } };
      let firstError: Result<void> | undefined;
      if (listener) { const result = updateBinding(listener); if (!result.ok) firstError = result; }
      // Continue updating all remaining healthy emitters even if one object temporarily has zero-scale / NaN.
      for (const b of emitters.values()) { const result = updateBinding(b); if (!result.ok && !firstError) firstError = result; }
      return firstError ?? { ok: true, value: undefined };
    },
    inspect: () => ({ listener: listener ? 1 : 0, emitters: emitters.size }),
    dispose(): void {
      if (disposed) return;
      listener = undefined; audio.setListener(initial()); disposed = true;
      for (const id of emitters.keys()) audio.removeEmitter(id); emitters.clear();
    },
  };
}
