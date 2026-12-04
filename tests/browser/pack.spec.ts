import { expect, test } from '@playwright/test';
test('Loose and temporary whole-file Pack decode the same 200 unique assets without Range; first-load tradeoff is recorded', async ({ page }) => {
  test.setTimeout(120000); await page.goto('/'); await page.waitForFunction(() => !!window.packProbe);
  const ranges: string[] = []; page.on('request', (r) => { if (r.headers().range) ranges.push(r.url()); });
  const loose = await page.evaluate(() => window.packProbe.compare('loose'));
  const pack = await page.evaluate(() => window.packProbe.compare('pack'));
  expect(loose.wholeDataset.mediaRequests).toBe(200); expect(pack.wholeDataset.mediaRequests).toBe(1); expect(pack.wholeDataset.bodyBytes).toBe(loose.wholeDataset.bodyBytes); expect(ranges).toEqual([]);
  expect(pack.firstBank.bodyBytes).toBeGreaterThan(loose.firstBank.bodyBytes); expect(pack.combinedEncodedPeakBytes).toBeLessThanOrEqual(16 * 1024 * 1024);
  expect(pack.disposed.resources.steadyPcm).toBe(0); expect(loose.disposed.resources.steadyPcm).toBe(0); expect(pack.externalEncodedCacheBytesAfter).toBe(0);
  await test.info().attach('pack-evidence', { body: JSON.stringify({ loose, pack, ranges, defaultFormat: 'loose' }), contentType: 'application/json' });
});
