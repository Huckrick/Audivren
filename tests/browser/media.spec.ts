import { expect, test } from '@playwright/test';
const record = async (data: unknown) => test.info().attach('media-evidence', { body: JSON.stringify(data), contentType: 'application/json' });
test('actual browser decodes all real encoded golden cases with matching effective duration and channels', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.mediaProbe);
  const result = await page.evaluate(() => window.mediaProbe.codecs()); expect(result.results).toHaveLength(14);
  for (const c of result.results) { expect(c.result.ok, c.source).toBe(true); if (c.result.ok) { expect(Math.abs(c.result.value.frames - c.expectedFrames), c.source).toBeLessThanOrEqual(2); expect(c.result.value.channels).toBe(c.expectedChannels); } }
  expect(result.disposed.backend.assets).toBe(0); await record(result);
});
test('PCM loop produces 100 exact wraparounds without extra silence or cumulative frame drift', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.mediaProbe);
  const result = await page.evaluate(() => window.mediaProbe.loops()); expect(result.cycles).toBe(100); expect(result.maxError).toBeLessThan(1e-6); expect(result.disposed.backend.voices).toBe(0); await record(result);
});
test('level-matched A/B audition page prepares originals and targets, and disposes on release', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/m0/qc/'); await expect(page.locator('#sample option')).toHaveCount(14);
  await page.locator('#prepare').press('Enter'); await expect(page.locator('#status')).toContainText('已就绪');
  await page.locator('#original').press('Enter'); await page.locator('#encoded').press('Enter');
  await expect(page.locator('#report')).toContainText('measuredLevelDeltaDb');
  await page.locator('#release').press('Enter'); await expect(page.locator('#report')).toContainText('"contextState": "closed"'); expect(errors).toEqual([]);
});
