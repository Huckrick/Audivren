import { expect, test } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
const record = async (data: unknown) => test.info().attach('spatial-evidence', { body: JSON.stringify(data), contentType: 'application/json' });
test('native equalpower flips channels with world position and listener rotation; distance gain is applied exactly once', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.spatialProbe);
  const left = await page.evaluate(() => window.spatialProbe.offline(-1, false, 'equalpower'));
  const right = await page.evaluate(() => window.spatialProbe.offline(1, false, 'equalpower'));
  const rotated = await page.evaluate(() => window.spatialProbe.offline(-1, true, 'equalpower'));
  const far = await page.evaluate(() => window.spatialProbe.offline(-2, false, 'equalpower'));
  expect(left.left).toBeGreaterThan(0.3); expect(left.right).toBeLessThan(1e-6);
  expect(right.right).toBeCloseTo(left.left, 4); expect(right.left).toBeLessThan(1e-6);
  expect(rotated.right).toBeCloseTo(left.left, 4); expect(rotated.left).toBeLessThan(1e-6);
  expect(far.left / left.left).toBeCloseTo(0.5, 4);
  expect(left.during.spatial.panners).toBe(1); expect(left.after.spatial).toEqual({ panners: 0, distanceGains: 0, emitters: 0, hrtfVoices: 0 });
  await record({ browser: page.context().browser()?.version(), left, right, rotated, far });
});
test('live HRTF produces signal, enforces 8 physical voices, and adapter detach releases every spatial voice', async ({ page }) => {
  await page.goto('/'); await page.locator('#spatial-play').press('Enter'); await expect(page.locator('#spatial-status')).toHaveText('HRTF PLAYING');
  await page.waitForFunction(() => !!window.spatialProbe.started());
  const started = await page.evaluate(() => window.spatialProbe.started()!);
  expect(started.posted.slice(0, 8).every((r) => r.ok)).toBe(true); expect(started.posted[8]).toMatchObject({ error: { code: 'VOICE_LIMIT' } }); expect(started.inspect.spatial.hrtfVoices).toBe(8);
  const result = await page.evaluate(() => window.spatialProbe.detach()); expect(result.signal).toBeGreaterThan(0.001);
  expect(result.afterDetach.runtime.backend.voices).toBe(0); expect(result.afterDetach.runtime.spatial.panners).toBe(0); expect(result.afterDetach.adapter).toEqual({ listener: 0, emitters: 0 });
  await record({ started, ...result });
});
test('real three WebGL scene renders and cleans up the audio instance', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/m0/three/'); await expect(page.locator('canvas')).toBeVisible();
  await page.locator('#start').press('Enter'); await expect(page.locator('#status')).toHaveText('空间循环播放中'); await expect(page.locator('#metrics')).toContainText('"panners": 1');
  const stage = JSON.parse(await readFile('config/development-stage.json', 'utf8')) as { workPackage: string }; await mkdir(`reports/${stage.workPackage}`, { recursive: true });
  await page.screenshot({ path: `reports/${stage.workPackage}/three-scene.png`, fullPage: true });
  await page.locator('#x').fill('4'); await page.locator('#turn').press('Enter'); await expect(page.locator('#metrics')).toContainText('"calls": 2');
  await page.locator('#stop').press('Enter'); await expect(page.locator('#status')).toHaveText('音频已释放'); await expect(page.locator('#metrics')).toContainText('"panners": 0'); expect(errors).toEqual([]);
});
