import type { AssetProvider, CancelToken, Result, RuntimeBank, RuntimeManifest } from '@audivren/contracts';
import { CancellationSource } from '@audivren/runtime-core';
import { FetchAssetProvider } from '@audivren/host-web';
import { createManagedRuntime } from '@audivren/runtime-web/managed';
const unwrap = <T>(r: Result<T>) => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const root = new URL('/m0/stress/', location.href).href;
interface PackIndex { bytes: number; entries: { url: string; offset: number; bytes: number; hash: string }[] }
async function compare(mode: 'loose' | 'pack') {
  const manifest: RuntimeManifest = await (await fetch(`${root}manifest.json`)).json();
  const banks: RuntimeBank[] = await Promise.all(manifest.banks.map(async (b) => await (await fetch(`${root}${b.url}`)).json() as RuntimeBank));
  const source = new CancellationSource(); const base = new FetchAssetProvider(root);
  let requests = 0, downloadedBytes = 0, bootstrapPeak = 0; let pack: Uint8Array | undefined; let provider: AssetProvider;
  const started = performance.now();
  if (mode === 'pack') {
    const index: PackIndex = await (await fetch('/pack/index.json')).json();
    if (!Number.isSafeInteger(index.bytes) || index.bytes <= 0 || index.bytes * 3 > 16 * 1024 * 1024 || index.entries.length !== 200) throw new Error('Prototype pack budget/index rejected');
    pack = await new FetchAssetProvider(new URL('/pack/', location.href).href).read('stress.pack', index.bytes, source.token); requests++; downloadedBytes += pack.length; bootstrapPeak = pack.length * 3;
    const map = new Map(index.entries.map((e) => [e.url, e]));
    for (const e of index.entries) if (!Number.isSafeInteger(e.offset) || !Number.isSafeInteger(e.bytes) || e.offset < 0 || e.bytes < 1 || e.offset + e.bytes > pack.length) throw new Error('Invalid whole-file pack bounds');
    provider = { async read(url: string, max: number, token: CancelToken) { if (token.cancelled) throw { code: 'CANCELLED' }; const e = map.get(url); if (!pack || !e || e.bytes > max) throw { code: 'LOAD_FAILED' }; return pack.slice(e.offset, e.offset + e.bytes); } };
  } else provider = { async read(url: string, max: number, token: CancelToken) { const bytes = await base.read(url, max, token); requests++; downloadedBytes += bytes.length; return bytes; } };
  const externalCache = pack?.length ?? 0;
  const context = new OfflineAudioContext(2, 1280, 48000);
  const audio = unwrap(createManagedRuntime({ manifest, banks, context, assets: provider, limits: { idleCacheBytes: 0, encodedBytes: 16 * 1024 * 1024 - externalCache } }));
  unwrap(await audio.loadBank(3001)); unwrap(await audio.loadBank(3002));
  const firstBank = { elapsedMs: performance.now() - started, bodyBytes: downloadedBytes, requests };
  for (const b of banks) unwrap(await audio.loadBank(b.id));
  for (const e of manifest.events) { const lease = unwrap(await audio.prepareEvent(e.id)); lease.release(); }
  const prepared = audio.inspect(); unwrap(await audio.dispose()); pack = undefined;
  return { mode, firstBank, wholeDataset: { elapsedMs: performance.now() - started, bodyBytes: downloadedBytes, mediaRequests: requests }, externalEncodedCacheBytesDuring: externalCache, externalEncodedCacheBytesAfter: 0, combinedEncodedPeakBytes: Math.max(bootstrapPeak, prepared.resources.peakEncodedWithCopies + externalCache), prepared, disposed: audio.inspect(), caveats: 'Test-only pack. Index/HTTP headers excluded from bodyBytes; bootstrap peak is conservative owned-byte reservation, not measured RSS. Full cache counts against encoded budget. Native decode/hash validation is real.' };
}
const probe = { compare };
declare global { interface Window { packProbe: typeof probe } }
window.packProbe = probe;
