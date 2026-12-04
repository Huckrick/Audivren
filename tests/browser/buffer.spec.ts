import { expect, test } from '@playwright/test';
const record = async (value: unknown) => test.info().attach('audio-evidence', { body: JSON.stringify(value), contentType: 'application/json' });
test('real OfflineAudioContext renders gain × bus × independent user volume once and then silence', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.bufferProbe);
  const result = await page.evaluate(() => window.bufferProbe.offline(false));
  await record({ browser: page.context().browser()?.version(), offlineGain: result });
  expect(result.rmsEarly).toBeCloseTo(0.5 / Math.sqrt(2) * 0.125, 3);
  expect(result.rmsLate).toBeCloseTo(result.rmsEarly, 3); expect(result.rmsSilence).toBeLessThan(1e-7);
  expect(result.state).toBe('Ended'); expect(result.afterDispose.backend).toMatchObject({ voices: 0, voiceGains: 0, buses: 0, userGains: 0, assets: 0, listeners: 0, pendingNotifications: 0 });
});
test('real fade scheduling stops before the source tail and preserves overlapping linear automation', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.bufferProbe);
  const result = await page.evaluate(() => window.bufferProbe.offline(true));
  expect(result.rmsEarly).toBeGreaterThan(0.01); expect(result.rmsLate).toBeLessThan(1e-7); expect(result.state).toBe('Ended');
  const ramp = await page.evaluate(() => window.bufferProbe.ramp()); expect(ramp.at25ms).toBeCloseTo(0.375, 4); expect(ramp.at75ms).toBeCloseTo(0.25, 4);
  await record({ fade: result, ramp });
});
test('real user gesture unlocks live audio; analyser sees signal; stop completes and external context remains owned by host', async ({ page }) => {
  await page.goto('/?autoplay'); await page.waitForFunction(() => !!window.bufferProbe?.autoplayResult());
  const prepared = await page.evaluate(() => window.bufferProbe.autoplayResult()!); expect(['suspended', 'interrupted']).toContain(prepared.state); expect(prepared.beforeGesture).toMatchObject({ error: { code: 'AUDIO_LOCKED' } });
  await page.locator('#audio-play').press('Enter'); await expect(page.locator('#audio-status')).toHaveText('PLAYING');
  const signal = await page.evaluate(() => window.bufferProbe.liveSignal()); expect(signal.rms).toBeGreaterThan(0.01); expect(signal.inspect.backend.voices).toBe(1);
  const stopped = await page.evaluate(() => window.bufferProbe.stopLive()); expect(stopped.state).toBe('Ended'); expect(stopped.inspect.backend.voices).toBe(0);
  const disposed = await page.evaluate(() => window.bufferProbe.disposeLive()); expect(disposed.contextState).toBe('running'); expect(disposed.inspect.backend.listeners).toBe(0);
  await record({ beforeGesture: prepared, signal, stopped, disposed });
});
test('closing the host Context ends live events, disconnects nodes and rejects later starts', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => !!window.bufferProbe); await page.evaluate(() => window.bufferProbe.initializeLive());
  await page.locator('#audio-play').press('Enter'); await expect(page.locator('#audio-status')).toHaveText('PLAYING');
  const result = await page.evaluate(() => window.bufferProbe.closeLive()); expect(result.handle).toBe('Ended'); expect(result.post).toMatchObject({ error: { code: 'DISPOSED' } }); expect(result.prepareAfterClose).toMatchObject({ error: { code: 'DISPOSED' } }); expect(result.inspect.backend).toMatchObject({ voices: 0, buses: 0, assets: 0 });
});
test('M0 HTML demo is usable and release closes its owned AudioContext', async ({ page }) => {
  await page.goto('/m0/'); await page.getByRole('button', { name: '启用音频并准备' }).press('Enter'); await expect(page.locator('#status')).toContainText('已就绪');
  await page.getByRole('button', { name: '播放循环' }).press('Enter'); await expect(page.locator('#metrics')).toContainText('"voices": 1');
  await page.getByRole('button', { name: '淡出停止' }).press('Enter'); await expect(page.locator('#metrics')).toContainText('"voices": 0');
  await page.getByRole('button', { name: '停止并释放全部资源' }).press('Enter'); await expect(page.locator('#status')).toContainText('已停止并释放'); await expect(page.locator('#metrics')).toContainText('"contextState": "closed"');
});
