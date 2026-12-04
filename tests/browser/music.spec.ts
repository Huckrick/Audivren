import { expect, test } from '@playwright/test';
async function open(page: import('@playwright/test').Page) { await page.goto('/m0/music/?automation=1'); await page.waitForFunction(() => !!window.musicProbe); await page.evaluate(() => window.musicProbe.ready); }
const record = async (data: unknown) => test.info().attach('music-evidence', { body: JSON.stringify(data), contentType: 'application/json' });
test('200-only real long music: 192/256/320 direct and Blob play signal, pause, resume, fade and clean up', async ({ page }) => {
  test.setTimeout(60000); const cases = []; const network: { path: string; status: number; method: string; declaredBytes: string | undefined; contentRange: string | undefined }[] = [];
  page.on('response', (r) => { if (/\.(?:opus|wav)$/.test(r.url())) network.push({ path: new URL(r.url()).pathname.split('/').at(-1)!, status: r.status(), method: r.request().method(), declaredBytes: r.headers()['content-length'], contentRange: r.headers()['content-range'] }); });
  await open(page);
  for (const mode of ['direct', 'blob']) for (const id of [5001, 5002, 5003]) {
    await page.selectOption('#track', String(id)); await page.selectOption('#mode', mode);
    await page.locator('#prepare').press('Enter'); await expect(page.locator('#status')).toContainText('已就绪');
    await page.locator('#play').press('Enter'); await expect(page.locator('#status')).toContainText('播放中');
    await page.waitForFunction(() => (window.musicProbe.snapshot().maxSignal ?? 0) > 1e-5 && (window.musicProbe.snapshot().media?.tracks[0]?.currentTimeSec ?? 0) > 0.15);
    const playing = await page.evaluate(() => window.musicProbe.snapshot()); expect(playing.backend?.pcmBytes).toBe(0); expect(playing.backend?.assets).toBe(0); expect(playing.backend?.externalInputs).toBe(1); expect(playing.media?.capabilities[mode as 'direct' | 'blob']).toBe(true);
    await page.locator('#pause').press('Enter'); const before = await page.evaluate(() => window.musicProbe.snapshot().media!.tracks[0]!.currentTimeSec); await page.waitForTimeout(120);
    const paused = await page.evaluate(() => window.musicProbe.snapshot().media!.tracks[0]!); expect(paused.paused).toBe(true); expect(Math.abs(paused.currentTimeSec - before)).toBeLessThan(0.06);
    await page.locator('#play').press('Enter'); await page.waitForFunction((time) => window.musicProbe.snapshot().media!.tracks[0]!.currentTimeSec > time + 0.1, before);
    await page.locator('#stop').press('Enter'); await expect(page.locator('#status')).toContainText('已停止');
    const stopped = await page.evaluate(() => window.musicProbe.snapshot()); expect(stopped.media?.tracks[0]?.state).toBe('Stopped'); expect(stopped.media?.tracks[0]?.paused).toBe(true); expect(stopped.media?.tracks[0]?.currentTimeSec).toBeLessThan(0.05);
    await page.locator('#release').press('Enter'); await expect(page.locator('#status')).toContainText('已释放');
    const released = await page.evaluate(() => window.musicProbe.snapshot());
    for (const key of ['mediaElements', 'mediaSourceNodes', 'mediaGains', 'objectUrls', 'blobBytes', 'inflightEncoded', 'copyBytes', 'pendingPreparations', 'pendingPlays', 'listeners'] as const) expect(released.media?.[key], key).toBe(0);
    expect(released.backend?.externalInputs).toBe(0); cases.push({ id, mode, playing, stopped, released });
  }
  expect(network.length).toBeGreaterThanOrEqual(6); for (const response of network) { expect(response.status).toBe(200); expect(response.contentRange).toBeUndefined(); }
  await record({ scope: 'short functional windows, not full-song/human listening or physical-device approval; Content-Length is declared bytes, complete GET transfer is separately verified', network, cases });
});
test('ordinary Media looping is observed after a real native wrap; no gapless claim', async ({ page }) => {
  await open(page); await page.selectOption('#track', '6001'); await page.locator('#loop').check(); await page.locator('#prepare').press('Enter'); await expect(page.locator('#status')).toContainText('已就绪'); await page.locator('#play').press('Enter');
  await page.waitForFunction(() => window.musicProbe.snapshot().media?.capabilities.ordinaryLoop === true, undefined, { timeout: 8000 });
  const evidence = await page.evaluate(() => window.musicProbe.snapshot()); expect(evidence.maxSignal).toBeGreaterThan(1e-5); expect(evidence.gapless).toBe(false); await record(evidence); await page.locator('#release').press('Enter');
});
test('Blob budget, HTTP error, corrupt payload and slow preparation return explicit failure and zero owned nodes', async ({ page }) => {
  await open(page); await page.locator('#prepare').press('Enter'); await expect(page.locator('#status')).toContainText('已就绪'); await page.locator('#release').press('Enter');
  const budget = await page.evaluate(() => window.musicProbe.prepare(5003, 'blob', { maxBlobBytes: 1024 })); expect(budget).toEqual({ ok: false, error: { code: 'BUDGET_EXCEEDED' } });
  const asset = await page.evaluate(() => window.musicProbe.catalog().find((a) => a.id === 6001)!); const url = asset.url;
  await page.route(`**/${url}`, (route) => route.fulfill({ status: 404, body: 'missing' }));
  const missing = await page.evaluate(() => window.musicProbe.prepare(6001, 'direct', { timeoutMs: 1500 })); expect(missing).toEqual({ ok: false, error: { code: 'LOAD_FAILED' } }); await page.unroute(`**/${url}`);
  await page.route(`**/${url}`, (route) => route.fulfill({ status: 200, body: Buffer.alloc(asset.bytes), contentType: 'audio/ogg; codecs=opus' }));
  const corrupt = await page.evaluate(() => window.musicProbe.prepare(6001, 'blob')); expect(corrupt).toEqual({ ok: false, error: { code: 'LOAD_FAILED' } }); await page.unroute(`**/${url}`);
  await page.route(`**/${url}`, async (route) => { await new Promise((resolve) => setTimeout(resolve, 350)); await route.abort(); });
  const timeout = await page.evaluate(() => window.musicProbe.prepare(6001, 'direct', { timeoutMs: 80 })); expect(timeout).toEqual({ ok: false, error: { code: 'MEDIA_TIMEOUT' } }); await page.unroute(`**/${url}`);
  const released = await page.evaluate(() => window.musicProbe.snapshot()); expect(released.media?.mediaElements).toBe(0); expect(released.media?.listeners).toBe(0); expect(released.backend?.externalInputs).toBe(0); await record({ budget, missing, corrupt, timeout, released });
});
test('release cancels in-flight Media, stale handles cannot restart, and repeated dispose is stable', async ({ page }) => {
  await open(page); await page.selectOption('#track', '6001'); await page.locator('#prepare').press('Enter'); await expect(page.locator('#status')).toContainText('已就绪');
  const result = await page.evaluate(async () => {
    const runtime = window.musicProbe.runtime()!; const t = runtime.inspect().media.tracks[0]!; const handle = { id: t.id, generation: t.generation };
    const playing = runtime.playMusic(handle, { loop: false, fadeMs: 50 }); runtime.releaseMusic(handle); runtime.releaseMusic(handle);
    const stale = await runtime.playMusic(handle, { loop: false, fadeMs: 0 }); const first = runtime.dispose(), second = runtime.dispose(); const same = first === second;
    return { playing: await playing, stale, same, disposal: await first, inspect: runtime.inspect() };
  });
  expect(result.playing.ok).toBe(false); expect(result.stale).toEqual({ ok: false, error: { code: 'INSTANCE_ENDED' } }); expect(result.same).toBe(true); expect(result.disposal.ok).toBe(true); expect(result.inspect.media.mediaElements).toBe(0); expect(result.inspect.media.pendingPlays).toBe(0); expect(result.inspect.backend.externalInputs).toBe(0); await page.locator('#release').press('Enter'); await record(result);
});
