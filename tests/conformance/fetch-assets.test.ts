import { afterEach, expect, it, vi } from 'vitest';
import { FetchAssetProvider } from '../../packages/host-web/src/fetch-assets.js';
import { CancellationSource } from '@audivren/runtime-core';
afterEach(() => vi.unstubAllGlobals());
function setup() { vi.stubGlobal('location', { href: 'https://example.test/demo/' }); return new FetchAssetProvider('./audio/', 100); }
it('uses a relative confined root and bounded actual bytes even without Content-Length', async () => {
  const provider = setup(); const fetcher = vi.fn(async (_url: RequestInfo | URL) => new Response(new Uint8Array([1, 2, 3]))); vi.stubGlobal('fetch', fetcher);
  expect(await provider.read('tone.wav', 3, new CancellationSource().token)).toEqual(new Uint8Array([1, 2, 3]));
  expect(String(fetcher.mock.calls[0]?.[0])).toBe('https://example.test/demo/audio/tone.wav');
  await expect(provider.read('tone.wav', 2, new CancellationSource().token)).rejects.toEqual({ code: 'BUDGET_EXCEEDED' });
});
it.each(['../private', '/private', 'https://evil.test/a', 'a%2f..', 'a\\b', ' a.wav', 'a?x', 'a#x', 'a\n.wav'])('rejects unsafe asset path %s before network', async (path) => {
  const provider = setup(); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  await expect(provider.read(path, 8, new CancellationSource().token)).rejects.toEqual({ code: 'INVALID_ARGUMENT' }); expect(fetcher).not.toHaveBeenCalled();
});
it('handles declared oversize, 404, abort, invalid limits and reader cleanup', async () => {
  const provider = setup(); const source = new CancellationSource();
  vi.stubGlobal('fetch', async () => new Response('a', { headers: { 'Content-Length': '1000' } }));
  await expect(provider.read('a', 8, source.token)).rejects.toEqual({ code: 'BUDGET_EXCEEDED' });
  vi.stubGlobal('fetch', async () => new Response('missing', { status: 404 }));
  await expect(provider.read('a', 8, source.token)).rejects.toEqual({ code: 'LOAD_FAILED' });
  source.cancel(); await expect(provider.read('a', 8, source.token)).rejects.toEqual({ code: 'CANCELLED' });
  await expect(provider.read('a', 0, new CancellationSource().token)).rejects.toEqual({ code: 'INVALID_ARGUMENT' });
});
