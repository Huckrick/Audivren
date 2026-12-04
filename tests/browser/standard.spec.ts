import { expect, test } from '@playwright/test';
const record = async (data: unknown) => test.info().attach('standard-evidence', { body: JSON.stringify(data), contentType: 'application/json' });
test('Standard actual native Layer PCM sums gains once through Bus and UserGain, with one shared decoded buffer', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.standardProbe); const result = await page.evaluate(() => window.standardProbe.offline());
  expect(result.ratio).toBeCloseTo(2 * 10 ** ((-4 - 6 - 5 - 3 - 3 - 6) / 20), 5); expect(result.started.backend.voices).toBe(2); expect(result.started.backend.assets).toBe(1); expect(result.disposed.resources.steadyPcm).toBe(0); expect(result.disposed.engine.physicalVoices).toBe(0); await record(result);
});
test('Standard actual native lowpass RTPC attenuates PCM and disconnects filters on disposal', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.standardProbe); const result = await page.evaluate(() => window.standardProbe.offline(true));
  expect(result.started.filters).toBe(1); expect(result.ratio).toBeLessThan(10 ** ((-4 - 6 - 3 - 3 - 6) / 20) * 0.2); expect(result.disposed.filters).toBe(0); expect(result.disposed.backend.voices).toBe(0); await record(result);
});
test('Standard live user gesture, pause/new-source resume and complete Bank resource release use actual nodes', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.standardProbe); await page.locator('#standard-play').press('Enter'); await expect(page.locator('#standard-status')).toHaveText('PLAYING'); await page.waitForFunction(() => window.standardProbe.signal() > 1e-5);
  const playing = await page.evaluate(() => window.standardProbe.inspect()); expect(playing.runtime?.backend.voices).toBe(1);
  expect((await page.evaluate(() => window.standardProbe.pause()))?.ok).toBe(true); await page.waitForFunction(() => window.standardProbe.inspect().runtime?.engine.physicalVoices === 0); expect((await page.evaluate(() => window.standardProbe.inspect())).state).toBe('Paused');
  expect((await page.evaluate(() => window.standardProbe.resume()))?.ok).toBe(true); await page.waitForFunction(() => window.standardProbe.signal() > 1e-5);
  const released = await page.evaluate(() => window.standardProbe.release()); expect(released.runtime?.resources.steadyPcm).toBe(0); expect(released.runtime?.backend.assets).toBe(0); expect(released.runtime?.engine.instances).toBe(0); await record({ playing, released });
});
