import type { EmitterConfig, Id, Pose, Result, Vec3 } from '@audivren/contracts';
const ok = (): Result<void> => ({ ok: true, value: undefined });
const invalid = (): Result<never> => ({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
const initial = (): Pose => ({ position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] });
function validVector(v: Vec3): boolean { return v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e12); }
export function validPose(p: Pose): boolean {
  if (!validVector(p.position) || !validVector(p.forward) || !validVector(p.up)) return false;
  const f = Math.hypot(...p.forward), u = Math.hypot(...p.up);
  const dot = p.forward[0] * p.up[0] + p.forward[1] * p.up[1] + p.forward[2] * p.up[2];
  return f > 1e-9 && u > 1e-9 && Math.abs(dot / f / u) < 0.99999;
}
function copyPose(to: Pose, from: Pose): void {
  const f = Math.hypot(...from.forward); const dot = (from.up[0] * from.forward[0] + from.up[1] * from.forward[1] + from.up[2] * from.forward[2]) / (f * f);
  const u = Math.hypot(from.up[0] - dot * from.forward[0], from.up[1] - dot * from.forward[1], from.up[2] - dot * from.forward[2]);
  for (let i = 0; i < 3; i++) {
    (to.position as [number, number, number])[i] = from.position[i]!;
    (to.forward as [number, number, number])[i] = from.forward[i]! / f;
    (to.up as [number, number, number])[i] = (from.up[i]! - dot * from.forward[i]!) / u;
  }
}
/** Numeric state only; inverse distance and cone attenuation have exactly one owner. */
export class SpatialScene {
  readonly listener = initial();
  private readonly emitters = new Map<Id, { config: EmitterConfig; pose: Pose }>();
  add(id: Id, config: EmitterConfig): Result<void> {
    const c = config.cone;
    if (!Number.isInteger(id) || id <= 0 || this.emitters.has(id) || !['equalpower', 'hrtf'].includes(config.model) || ![config.refDistance, config.maxDistance, config.rolloff].every(Number.isFinite) || config.refDistance <= 0 || config.maxDistance < config.refDistance || config.rolloff < 0 || (c && (![c.innerDegrees, c.outerDegrees, c.outerGainDb].every(Number.isFinite) || c.innerDegrees < 0 || c.outerDegrees < c.innerDegrees || c.outerDegrees > 360 || c.outerGainDb < -120 || c.outerGainDb > 0))) return invalid();
    this.emitters.set(id, { config: { ...config, ...(c ? { cone: { ...c } } : {}) }, pose: initial() }); return ok();
  }
  setListener(pose: Pose): Result<void> { if (!validPose(pose)) return invalid(); copyPose(this.listener, pose); return ok(); }
  setEmitter(id: Id, pose: Pose): Result<void> {
    const emitter = this.emitters.get(id); if (!emitter) return { ok: false, error: { code: 'UNKNOWN_ID' } };
    if (!validPose(pose)) return invalid(); copyPose(emitter.pose, pose); return ok();
  }
  get(id: Id) { return this.emitters.get(id); }
  ids(): IterableIterator<Id> { return this.emitters.keys(); }
  remove(id: Id): void { this.emitters.delete(id); }
  clear(): void { this.emitters.clear(); }
  attenuation(id: Id): number {
    const e = this.emitters.get(id); if (!e) return 0;
    const x = this.listener.position[0] - e.pose.position[0], y = this.listener.position[1] - e.pose.position[1], z = this.listener.position[2] - e.pose.position[2];
    const distance = Math.hypot(x, y, z); const c = e.config;
    const clamped = Math.min(c.maxDistance, Math.max(c.refDistance, distance));
    let gain = c.refDistance / (c.refDistance + c.rolloff * (clamped - c.refDistance));
    if (c.cone && distance > 1e-9) {
      const dot = (x * e.pose.forward[0] + y * e.pose.forward[1] + z * e.pose.forward[2]) / distance;
      const angle = Math.acos(Math.min(1, Math.max(-1, dot))) * 360 / Math.PI;
      const outer = Math.pow(10, c.cone.outerGainDb / 20);
      if (angle >= c.cone.outerDegrees) gain *= outer;
      else if (angle > c.cone.innerDegrees) gain *= 1 + (outer - 1) * (angle - c.cone.innerDegrees) / (c.cone.outerDegrees - c.cone.innerDegrees);
    }
    return gain;
  }
}
