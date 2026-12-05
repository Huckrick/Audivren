import type { EmitterConfig, Id, Pose, SpatialRuntimeControl, Vec3 } from '@audivren/contracts';

export interface CapturedPose {
  name: string;
  position: Vec3;
  forward: Vec3;
}

export interface CapturedEmitter extends CapturedPose {
  id: number;
  maxDistance: number;
  cone?: { innerDegrees: number; outerDegrees: number; outerGainDb: number };
}

export interface SpatialCapture {
  kind: 'audivren-spatial-v1';
  session: string;
  source: string;
  listener: CapturedPose | null;
  emitters: CapturedEmitter[];
}

/** Records successful host pose submissions. No listener or emitter is inferred from initial poses. */
export function createSpatialTracker(runtime: SpatialRuntimeControl, source: string, session: string) {
  let listener: CapturedPose | null = null;
  const emitters = new Map<Id, { config: EmitterConfig; pose?: CapturedPose }>();
  const copy = (pose: Pose, name: string): CapturedPose => ({ name, position: [...pose.position], forward: [...pose.forward] });
  const control: SpatialRuntimeControl = {
    createEmitter(config) {
      const result = runtime.createEmitter(config);
      if (result.ok && emitters.size < 128) {
        emitters.set(result.value, { config: config.cone ? { ...config, cone: { ...config.cone } } : { ...config } });
      }
      return result;
    },
    setEmitter(id, pose) {
      const result = runtime.setEmitter(id, pose);
      const emitter = emitters.get(id);
      if (emitter && result.ok) emitter.pose = copy(pose, emitter.pose?.name ?? `Emitter ${id}`);
      return result;
    },
    setListener(pose) {
      const result = runtime.setListener(pose);
      if (result.ok) listener = copy(pose, listener?.name ?? 'Listener');
      return result;
    },
    removeEmitter(id) {
      runtime.removeEmitter(id);
      emitters.delete(id);
    },
  };
  return {
    control,
    nameListener(name: string) { if (listener) listener = { ...listener, name: name.slice(0, 80) || 'Listener' }; },
    nameEmitter(id: Id, name: string) {
      const emitter = emitters.get(id);
      if (emitter?.pose) emitter.pose = { ...emitter.pose, name: name.slice(0, 80) || emitter.pose.name };
    },
    capture(): SpatialCapture {
      return {
        kind: 'audivren-spatial-v1', source, session, listener,
        emitters: [...emitters].flatMap(([id, { config, pose }]) => pose
          ? [{ id, ...pose, maxDistance: config.maxDistance, ...(config.cone ? { cone: { ...config.cone } } : {}) }]
          : []),
      };
    },
    clear() { listener = null; emitters.clear(); },
  };
}

export function isSpatialCapture(value: unknown): value is SpatialCapture {
  if (!value || typeof value !== 'object') return false;
  const capture = value as Partial<SpatialCapture>;
  const vector = (v: unknown): v is Vec3 =>
    Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e12);
  const pose = (item: unknown): item is CapturedPose => {
    if (!item || typeof item !== 'object') return false;
    const p = item as Partial<CapturedPose>;
    return typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 80 &&
      vector(p.position) && vector(p.forward) && Math.hypot(...p.forward) > 0;
  };
  const ids = new Set<number>();
  return capture.kind === 'audivren-spatial-v1' &&
    typeof capture.session === 'string' && /^[\w-]{1,80}$/.test(capture.session) &&
    typeof capture.source === 'string' && capture.source.length > 0 && capture.source.length <= 80 &&
    (capture.listener === null || pose(capture.listener)) &&
    Array.isArray(capture.emitters) && capture.emitters.length <= 128 &&
    capture.emitters.every((e) => {
      if (!pose(e) || !Number.isSafeInteger(e.id) || e.id < 1 || e.id > 0xffffffff || ids.has(e.id) ||
          !Number.isFinite(e.maxDistance) || e.maxDistance <= 0 || e.maxDistance > 1e12) return false;
      ids.add(e.id);
      const cone = e.cone;
      return cone === undefined || !!cone && Number.isFinite(cone.innerDegrees) && Number.isFinite(cone.outerDegrees) &&
        cone.innerDegrees >= 0 && cone.outerDegrees >= cone.innerDegrees && cone.outerDegrees <= 360 &&
        Number.isFinite(cone.outerGainDb) && cone.outerGainDb >= -120 && cone.outerGainDb <= 0;
    });
}
