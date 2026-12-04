import type { CancelToken, MusicAsset, MusicHandle, Result } from '@audivren/contracts';
import { CancellationSource, runHostTask } from '@audivren/runtime-core';
import { WebAudioBackend } from '@audivren/backend-web';
import { WebMediaBackend } from '@audivren/backend-web/media';
import type { MediaOptions, ResolvedMusicAsset } from '@audivren/backend-web/media';
import { FetchAssetProvider, WebScheduler, assetRoot, resolveAssetURL } from '@audivren/host-web';
export interface MusicRuntimeOptions extends MediaOptions { catalog: MusicAsset[]; baseUrl?: string; context?: AudioContext; output?: AudioNode }
export function createMusicRuntime(options: MusicRuntimeOptions): Result<MusicRuntime> {
  try {
    const root = assetRoot(options.baseUrl ?? './'), ids = new Set<number>();
    if (!Array.isArray(options.catalog) || options.catalog.length > 10000 || !['direct', 'blob'].includes(options.mode)) return { ok: false, error: { code: 'INVALID_ARGUMENT' } };
    for (const value of [options.maxBlobBytes ?? 16777216, options.maxPeakEncodedBytes ?? 50331648, options.timeoutMs ?? 15000]) if (!Number.isSafeInteger(value) || value <= 0) return { ok: false, error: { code: 'INVALID_ARGUMENT' } };
    if ((options.maxPeakEncodedBytes ?? 50331648) < (options.maxBlobBytes ?? 16777216)) return { ok: false, error: { code: 'INVALID_ARGUMENT' } };
    const catalog: ResolvedMusicAsset[] = options.catalog.map((a) => {
      if (!Number.isInteger(a.id) || a.id <= 4 || a.id > 0xffff_ffff || ids.has(a.id) || !Number.isSafeInteger(a.bytes) || a.bytes <= 0 || a.bytes > 26214400 || !/^[0-9a-f]{64}$/.test(a.targetHash) || !Number.isFinite(a.durationSec) || a.durationSec <= 0 || a.durationSec > 3600 || !['audio/ogg; codecs=opus', 'audio/wav', 'audio/mp4'].includes(a.mime)) throw new TypeError('Invalid music asset');
      ids.add(a.id); return { ...a, resolvedUrl: resolveAssetURL(root, a.url).href };
    });
    return { ok: true, value: assembleMusic(options, catalog) };
  } catch { return { ok: false, error: { code: 'INVALID_ARGUMENT' } }; }
}
function assembleMusic(options: MusicRuntimeOptions, catalog: ResolvedMusicAsset[]) {
  const scheduler = new WebScheduler(), provider = new FetchAssetProvider(options.baseUrl ?? './', options.timeoutMs ?? 15000);
  const backend = new WebAudioBackend(scheduler, { ...(options.context ? { context: options.context } : {}), ...(options.output ? { output: options.output } : {}) });
  for (const [id, parent] of [[1, null], [2, 1], [3, 1], [4, 1]] as const) { const created = backend.createBus(id, parent); if (!created.ok) { void backend.dispose(); throw new Error('Bus creation failed'); } }
  let media: WebMediaBackend;
  try { media = new WebMediaBackend(backend, provider, scheduler, catalog, options); } catch (error) { void backend.dispose(); throw error; }
  const lifetime = new CancellationSource(); let disposal: Promise<Result<void>> | undefined;
  return {
    unlock: () => runHostTask(() => backend.unlock()),
    prepareMusic: (id: number, token: CancelToken = lifetime.token) => media.prepareMusic(id, token),
    playMusic: (handle: MusicHandle, playOptions: { loop: boolean; fadeMs: number }) => media.playMusic(handle, playOptions),
    pauseMusic: (handle: MusicHandle) => media.pauseMusic(handle),
    stopMusic: (handle: MusicHandle, fadeMs = 100) => media.stopMusic(handle, fadeMs),
    releaseMusic: (handle: MusicHandle) => media.releaseMusic(handle),
    setUserVolume: (db: number, rampMs = 20) => backend.setUserGain(db, rampMs),
    setMusicVolume(db: number, rampMs = 20): Result<void> { if (disposal || backend.clock.state() === 'closed') return { ok: false, error: { code: 'DISPOSED' } }; try { backend.setBusGain(3, db, backend.clock.nowSec(), rampMs); return { ok: true, value: undefined }; } catch { return { ok: false, error: { code: 'INVALID_ARGUMENT' } }; } },
    inspect: () => ({ backend: backend.inspect(), media: media.inspect() }),
    dispose(): Promise<Result<void>> {
      if (disposal) return disposal; lifetime.cancel();
      disposal = (async () => { try { await media.dispose(); await backend.dispose(); return { ok: true as const, value: undefined }; } catch { return { ok: false as const, error: { code: 'BACKEND_FAILED' as const } }; } })(); return disposal;
    },
  };
}
export type MusicRuntime = ReturnType<typeof assembleMusic>;
