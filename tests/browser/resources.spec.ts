import { expect, test } from '@playwright/test';
test.setTimeout(180000);
const record = async (data: unknown) => test.info().attach('resource-evidence', { body: JSON.stringify(data), contentType: 'application/json' });
async function start(page: import('@playwright/test').Page) {
  await page.goto('/m0/stress/'); await expect(page.locator('#start')).toBeEnabled();
  await page.locator('#start').press('Enter'); await expect(page.locator('#status')).toHaveText('READY', { timeout: 30000 });
}
test('100 actual scene switches preserve 8 common HRTF loops and release scene ownership and nodes', async ({ page }) => {
  await start(page); await page.evaluate(() => window.stressProbe.startContinuous());
  const result = await page.evaluate(() => window.stressProbe.sceneSwitches(100));
  expect(result.count).toBe(100); expect(result.snapshot.runtime!.resources).toMatchObject({ reservedPcm: 0, inflightEncoded: 0, copyBytes: 0, preparePins: 0, activeVoices: 8, observedDecodeOvershootBytes: 0 });
  expect(result.snapshot.spatial).toMatchObject({ panners: 8, hrtfVoices: 8 }); expect(result.snapshot.signalRms).toBeGreaterThan(0.0001);
  expect(result.snapshot.runtime!.resources.peakManagedPcm).toBeLessThanOrEqual(80 * 1024 * 1024);
  const disposed = await page.evaluate(() => window.stressProbe.release()); expect(disposed.runtime!.resources).toMatchObject({ steadyPcm: 0, reservedPcm: 0, pendingTasks: 0, activeVoices: 0, bankPins: 0, preparePins: 0 }); expect(disposed.spatial!.panners).toBe(0); expect(disposed.contextState).toBe('closed');
  await record({ browser: page.context().browser()?.version(), result, disposed });
});
test('10k real post/stop performs no network, then 8/16/32/64 native voice stairs return to baseline', async ({ page }) => {
  await start(page); const mediaRequests: string[] = []; page.on('request', (r) => { if (r.url().includes('/media/')) mediaRequests.push(r.url()); });
  const burst = await page.evaluate(() => window.stressProbe.burst(10000)); expect(burst.count).toBe(10000); expect(mediaRequests).toHaveLength(0); expect(burst.p95Ms).toBeLessThan(2);
  expect(burst.snapshot.runtime!.engine.instances).toBe(0); expect(burst.snapshot.runtime!.backend.voices).toBe(0); expect(burst.snapshot.runtime!.resources.activeVoices).toBe(0);
  const stairs = await page.evaluate(() => window.stressProbe.stairs()); expect(stairs.stages.map((s) => s.voices)).toEqual([8, 16, 32, 64]);
  for (const s of stairs.stages) { expect(s.snapshot.runtime!.backend.voices).toBe(s.voices); expect(s.snapshot.runtime!.resources.activeVoices).toBe(s.voices); expect(s.snapshot.spatial!.panners).toBe(s.voices); expect(s.snapshot.spatial!.hrtfVoices).toBe(8); expect(s.snapshot.signalRms).toBeGreaterThan(0.0001); }
  expect(stairs.stages[2]!.controlP95Ms).toBeLessThan(1); expect(stairs.after.runtime!.backend.voices).toBe(0); expect(stairs.after.spatial!.panners).toBe(0);
  const disposed = await page.evaluate(() => window.stressProbe.release()); await record({ burst, mediaRequests, stairs, disposed });
});
test('200 unique resources exceed the steady budget explicitly; releasing leases and banks recovers PCM', async ({ page }) => {
  await start(page); const result = await page.evaluate(() => window.stressProbe.overBudget());
  expect(result.outcomes.BUDGET_EXCEEDED).toBeGreaterThan(0); expect(Object.keys(result.outcomes).every((k) => ['ready', 'BUDGET_EXCEEDED'].includes(k))).toBe(true);
  expect(result.heldSnapshot.runtime!.resources.steadyPcm).toBeLessThanOrEqual(64 * 1024 * 1024); expect(result.heldSnapshot.runtime!.resources.peakManagedPcm).toBeLessThanOrEqual(80 * 1024 * 1024);
  expect(result.after.runtime!.resources.preparePins).toBe(0); expect(result.after.runtime!.resources.steadyPcm).toBeLessThan(result.heldSnapshot.runtime!.resources.steadyPcm);
  const disposed = await page.evaluate(() => window.stressProbe.release()); await record({ result, disposed });
});
