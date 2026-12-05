import { test, expect } from '@playwright/test';
test('T19 landing and music entry load only relative static modules and no audio before user preparation', async ({ page, request, baseURL }) => {
  const requests: string[] = []; page.on('request', (r) => requests.push(r.url()));
  await page.goto('/m0/'); await expect(page.locator('a[href="./music/"]')).toBeVisible();
  await page.locator('a[href="./music/"]').click(); await page.waitForFunction(() => !!window.musicProbe); await page.evaluate(() => window.musicProbe.ready);
  const origin = new URL('/m0/', baseURL).origin;
  expect(requests.filter((url) => /\.(?:opus|wav)(?:\?|$)/.test(url))).toEqual([]);
  expect(requests.every((url) => new URL(url).origin === origin)).toBe(true);
  const missing = await request.get('/m0/music/not-present.opus'); expect(missing.status()).toBe(404);
  const asset = await page.evaluate(() => window.musicProbe.catalog().find((a) => a.id === 6001)!);
  const full = await request.get(`/m0/music/${asset.url}`, { headers: { Range: 'bytes=0-31' } });
  expect(full.status()).toBe(200); expect(full.headers()['content-range']).toBeUndefined(); expect(full.headers()['content-type']).toContain('audio/ogg'); expect((await full.body()).length).toBe(asset.bytes);
  await test.info().attach('static-evidence', { body: JSON.stringify({ requests: requests.map((url) => new URL(url).pathname), missingAsset: missing.status(), rangeRequest: { status: full.status(), receivedBytes: (await full.body()).length, declaredBytes: asset.bytes }, initialAudioBytes: 0 }), contentType: 'application/json' });
});
