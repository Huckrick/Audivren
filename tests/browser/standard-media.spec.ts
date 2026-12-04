import { expect, test } from '@playwright/test';
test('formal Bank shares unique IDs across native Media and Buffer, then waits for real stop before releasing all resources', async ({ page }) => {
  await page.goto('/'); await page.locator('#standard-media-prepare').press('Enter'); await expect(page.locator('#standard-media-status')).toHaveText('READY');
  await page.locator('#standard-media-play').press('Enter'); await page.waitForFunction(() => window.standardMediaProbe.inspect().state === 'Playing' && window.standardMediaProbe.signal() > 1e-5);
  const playing = await page.evaluate(() => window.standardMediaProbe.inspect()); const buffer = await page.evaluate(() => window.standardMediaProbe.postBuffer()); expect(buffer).not.toBe(playing.id);
  expect(playing.runtime?.media.mediaElements).toBe(1); expect(playing.runtime?.media.decodedPcmInAudioBuffers).toBe(0); expect(playing.runtime?.mediaResources.activeReferences).toBe(1);
  expect((await page.evaluate(() => window.standardMediaProbe.pause()))?.ok).toBe(true); expect((await page.evaluate(() => window.standardMediaProbe.inspect())).state).toBe('Paused');
  expect((await page.evaluate(() => window.standardMediaProbe.resume()))?.ok).toBe(true); await page.waitForFunction(() => window.standardMediaProbe.inspect().state === 'Playing');
  const unloaded = await page.evaluate(() => window.standardMediaProbe.unload()); expect(unloaded.state).toBe('Ended'); expect(unloaded.runtime?.media.mediaElements).toBe(0); expect(unloaded.runtime?.mediaResources.activeReferences).toBe(0);
  const disposed = await page.evaluate(() => window.standardMediaProbe.dispose()); expect(disposed.runtime?.backend.externalInputs).toBe(0); expect(disposed.runtime?.engine.instances).toBe(0); expect(disposed.runtime?.resources.steadyPcm).toBe(0); expect(disposed.runtime?.media.listeners).toBe(0);
  await test.info().attach('native-bank-media', { body: JSON.stringify({ playing, buffer, unloaded, disposed, scope: 'short native browser functional test; human quality/device/long testing pending' }), contentType: 'application/json' });
});
