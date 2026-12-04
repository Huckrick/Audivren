import { createSpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import { FetchAssetProvider, readRuntimeDocuments } from '@audivren/host-web';

const unwrap = (result) => {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
};

// Construct during the browser gesture, before metadata or audio fetch.
async function open(manifestUrl) {
  const url = new URL(manifestUrl, location.href);
  const baseUrl = new URL('./', url).href;
  const assets = new FetchAssetProvider(baseUrl);
  const context = new AudioContext();
  let audio;
  try {
    await context.resume();
    const docs = unwrap(await readRuntimeDocuments(assets, url.pathname.split('/').pop()));
    audio = unwrap(createSpatialMediaAudioRuntime({ ...docs, assets, baseUrl, context }));
    unwrap(await audio.unlock());
    return {
      audio,
      close: async () => {
        try {
          unwrap(await audio.dispose());
        } finally {
          await context.close();
        }
      },
    };
  } catch (error) {
    try {
      if (audio) await audio.dispose();
    } finally {
      await context.close();
    }
    throw error;
  }
}

export function createGodotBridge(openSession = open) {
  let session;
  let initializing = false;
  let generation = 0;
  const handles = new Map();
  const leases = new Map();
  const ready = () => {
    if (!session) throw new Error('NOT_INITIALIZED');
    return session.audio;
  };
  const close = async () => {
    for (const lease of leases.values()) lease.release();
    leases.clear();
    handles.clear();
    const old = session;
    session = undefined;
    if (old) await old.close();
  };
  async function operation(method, args) {
    if (method === 'initialize') {
      if (initializing) throw new Error('INITIALIZATION_BUSY');
      initializing = true;
      const version = ++generation;
      try {
        await close();
        const next = await openSession(args[0]);
        if (version !== generation) {
          await next.close();
          throw new Error('CANCELLED');
        }
        session = next;
      } finally {
        initializing = false;
      }
      return;
    }
    if (method === 'dispose') {
      generation++;
      await close();
      return;
    }
    const audio = ready();
    if (method === 'loadBank' || method === 'unloadBank') {
      unwrap(await audio[method](args[0]));
      return;
    }
    if (method === 'prepareEvent') {
      const lease = unwrap(await audio.prepareEvent(args[0]));
      if (audio !== session?.audio) {
        lease.release();
        throw new Error('CANCELLED');
      }
      leases.get(args[0])?.release();
      leases.set(args[0], lease);
      return;
    }
    throw new Error('INVALID_ARGUMENT');
  }
  return {
    begin(method, json) {
      const result = { done: false, error: '' };
      void operation(method, JSON.parse(json))
        .catch((e) => {
          result.error = String(e.message ?? e);
        })
        .finally(() => {
          result.done = true;
        });
      return result;
    },
    invokeAudio(method, json) {
      try {
        const args = JSON.parse(json),
          audio = ready();
        for (const [id, { handle }] of handles)
          if (['Ended', 'Cancelled', 'Failed'].includes(handle.state())) handles.delete(id);
        let value = null;
        if (method === 'postEvent') {
          const handle = unwrap(audio.postEvent(...args));
          handles.set(handle.id, { handle, emitter: args[1]?.emitterId });
          value = handle.id;
        } else if (method === 'stopInstance') {
          const entry = handles.get(args[0]);
          if (!entry) throw new Error('INSTANCE_ENDED');
          unwrap(entry.handle.stop(args[1]));
        } else if (method === 'stopEmitter') {
          for (const { handle, emitter } of handles.values())
            if (emitter === args[0]) unwrap(handle.stop(args[1]));
        } else if (method === 'releaseEvent') {
          leases.get(args[0])?.release();
          leases.delete(args[0]);
        } else if (method === 'removeEmitter') audio.removeEmitter(args[0]);
        else if (
          [
            'createEmitter',
            'setEmitter',
            'setListener',
            'setRTPC',
            'setSwitch',
            'setState',
            'setUserVolume',
          ].includes(method)
        )
          value = unwrap(audio[method](...args)) ?? null;
        else throw new Error('INVALID_ARGUMENT');
        return JSON.stringify({ ok: true, value });
      } catch (e) {
        return JSON.stringify({ ok: false, error: String(e.message ?? e) });
      }
    },
  };
}
if (typeof window !== 'undefined') window.AudivrenBridge = createGodotBridge();
