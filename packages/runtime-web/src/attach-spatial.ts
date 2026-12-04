import type { EmitterConfig, Id, Pose, Result } from '@audivren/contracts';
import { SpatialScene } from '@audivren/runtime-core';
import type { WebAudioBackend } from '@audivren/backend-web';
import type { WebSpatialAudio } from '@audivren/backend-web/spatial';

export function attachSpatial<T extends { inspect(): object; dispose(): Promise<Result<void>> }>(runtime: T, engine: { stopEmitter(id: Id): void }, backend: WebAudioBackend, spatial: WebSpatialAudio) {
  const { inspect, dispose, ...methods } = runtime;
  const scene = new SpatialScene(); let nextEmitter = 0, disposed = false;
  const closed = () => disposed || backend.clock.state() === 'closed';
  const failure = (): Result<never> => ({ ok: false, error: { code: 'DISPOSED' } });
  const sync = (id: Id): Result<void> => {
    const emitter = scene.get(id);
    return emitter ? spatial.setEmitter(id, emitter.pose, backend.clock.nowSec(), scene.attenuation(id)) : { ok: false, error: { code: 'UNKNOWN_ID' } };
  };
  const syncAttenuation = (id: Id): Result<void> => {
    const emitter = scene.get(id);
    if (!emitter) return { ok: false, error: { code: 'UNKNOWN_ID' } };
    const at = backend.clock.nowSec();
    return spatial.setEmitterAttenuation
      ? spatial.setEmitterAttenuation(id, scene.attenuation(id), at)
      : spatial.setEmitter(id, emitter.pose, at, scene.attenuation(id));
  };
  return {
    ...methods,
    createEmitter(config: EmitterConfig): Result<Id> {
      if (closed()) return failure(); if (nextEmitter >= 0xffff_ffff) return { ok: false, error: { code: 'VOICE_LIMIT' } };
      const id = ++nextEmitter, registered = scene.add(id, config); if (!registered.ok) return registered;
      const added = spatial.addEmitter(id, config.model); if (!added.ok) { scene.remove(id); return added; }
      const synced = sync(id); if (!synced.ok) { scene.remove(id); spatial.removeEmitter(id); return synced; }
      return { ok: true, value: id };
    },
    setListener(pose: Pose): Result<void> {
      if (closed()) return failure(); const updated = scene.setListener(pose); if (!updated.ok) return updated;
      const applied = spatial.setListener(scene.listener, backend.clock.nowSec()); if (!applied.ok) return applied;
      for (const id of scene.ids()) { const result = syncAttenuation(id); if (!result.ok) return result; }
      return applied;
    },
    setEmitter(id: Id, pose: Pose): Result<void> { if (closed()) return failure(); const updated = scene.setEmitter(id, pose); return updated.ok ? sync(id) : updated; },
    removeEmitter(id: Id): void { engine.stopEmitter(id); scene.remove(id); spatial.removeEmitter(id); },
    inspect: () => ({ ...inspect.call(runtime), spatial: spatial.inspect() }) as ReturnType<T['inspect']> & { spatial: ReturnType<WebSpatialAudio['inspect']> },
    dispose(): Promise<Result<void>> { disposed = true; scene.clear(); return dispose.call(runtime); },
  };
}
