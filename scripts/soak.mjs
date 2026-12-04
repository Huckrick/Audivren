import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { release, cpus } from 'node:os';
const durationSec = Number(process.argv[2] ?? 3600);
if (!Number.isFinite(durationSec) || durationSec < 60 || durationSec > 7200) throw new Error('Soak duration must be 60..7200 seconds; only >=3600 qualifies for T17');
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.tools/playwright');
const { chromium } = await import('@playwright/test');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await mkdir('reports/WP03A', { recursive: true }); await mkdir('reports/local', { recursive: true });
let serverOutput = '';
const server = spawn(process.execPath, ['scripts/serve-harness.mjs'], { env: { ...process.env, AUDIVREN_HARNESS_PORT: '4174' }, stdio: ['ignore', 'pipe', 'pipe'] });
for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => { serverOutput += chunk.toString().replaceAll(resolve('.'), '<repo>'); });
let browserServer, browser, page;
const report = { status: 'RUNNING', durationRequestedSec: durationSec, qualifiesOneHour: false, host: { os: process.platform, release: release(), arch: process.arch, cpu: cpus()[0]?.model }, startedAtUtc: new Date().toISOString(), scope: 'Actual elapsed-time headless desktop Chromium + 8 continuous native HRTF loops, 30Hz control and repeated scene/resource traffic; no physical-device/quality approval', samples: [], notRun: ['Android physical device', 'iOS physical device', 'Human listening'] };
const reportFile = durationSec >= 3600 ? 'reports/WP03A/soak-1h.json' : 'reports/local/soak-short.json';
let stopRequested = false;
process.once('SIGINT', () => { stopRequested = true; });
process.once('SIGTERM', () => { stopRequested = true; });
async function save() { await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n'); }
function processMemory(rootPid) {
  const p = spawnSync('ps', ['-axo', 'pid=,ppid=,rss=,comm='], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (p.status !== 0) return { status: 'NOT AVAILABLE', reason: 'ps access unavailable' };
  const rows = p.stdout.split('\n').flatMap((line) => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+/.exec(line); return m ? [{ pid: Number(m[1]), parent: Number(m[2]), rssKiB: Number(m[3]) }] : []; });
  const owned = new Set([rootPid]); let changed = true;
  while (changed) { changed = false; for (const row of rows) if (owned.has(row.parent) && !owned.has(row.pid)) { owned.add(row.pid); changed = true; } }
  const selected = rows.filter((row) => owned.has(row.pid));
  return { status: 'MEASURED', ownedProcessCount: selected.length, browserProcessTreeRssBytes: selected.reduce((sum, row) => sum + row.rssKiB * 1024, 0), meaning: 'OS RSS of this automation-owned browser process tree; not JS Heap, not managed PCM, not a mobile-device measurement' };
}
function slope(samples, field) {
  const points = samples.filter((s) => s.elapsedSec >= 600 && Number.isFinite(field(s)));
  if (points.length < 3) return null;
  const x = points.reduce((s, p) => s + p.elapsedSec, 0) / points.length, y = points.reduce((s, p) => s + field(p), 0) / points.length;
  return points.reduce((s, p) => s + (p.elapsedSec - x) * (field(p) - y), 0) / points.reduce((s, p) => s + (p.elapsedSec - x) ** 2, 0) * 3600;
}
try {
  let ready = false;
  for (let i = 0; i < 150; i++) { if (server.exitCode !== null) throw new Error('Soak server exited'); try { ready = (await fetch('http://127.0.0.1:4174/m0/stress/')).ok; } catch { /* Startup only. */ } if (ready) break; await pause(200); }
  if (!ready) throw new Error('Soak server did not start');
  report.bundleSha256 = createHash('sha256').update(await readFile('.tools/m0-site/stress/app.js')).digest('hex');
  report.fixtureReceipt = JSON.parse(await readFile('.tools/stress-site/receipt.json', 'utf8'));
  browserServer = await chromium.launchServer({ headless: true, handleSIGINT: false, handleSIGTERM: false, args: ['--autoplay-policy=document-user-activation-required', '--js-flags=--expose-gc'] });
  browser = await chromium.connect(browserServer.wsEndpoint()); report.browser = browser.version();
  page = await browser.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:4174/m0/stress/'); await page.locator('#start').waitFor(); await page.waitForFunction(() => !document.querySelector('#start').disabled); await page.locator('#start').press('Enter'); await page.waitForFunction(() => document.querySelector('#status').textContent === 'READY');
  await page.evaluate(() => window.stressProbe.startContinuous()); await pause(200);
  const cdp = await page.context().newCDPSession(page);
  const initial = await page.evaluate(() => window.stressProbe.inspect());
  const start = performance.now(); let nextSample = 0, nextScene = 0, iterations = 0; const controls = [];
  while (!stopRequested && (performance.now() - start) / 1000 < durationSec) {
    const elapsedSec = (performance.now() - start) / 1000;
    if (errors.length) throw new Error(`Browser page error: ${errors[0]}`);
    if (elapsedSec >= nextScene) { await page.evaluate(() => window.stressProbe.soakStep()); nextScene = elapsedSec + 2; }
    const timing = await page.evaluate((phase) => { const t = performance.now(); window.stressProbe.moveEmitters(phase, 32); return performance.now() - t; }, elapsedSec / 3); controls.push(timing); iterations++;
    if (elapsedSec >= nextSample) {
      await cdp.send('HeapProfiler.collectGarbage');
      const heap = await cdp.send('Runtime.getHeapUsage'); const snapshot = await page.evaluate(() => window.stressProbe.inspect());
      const resources = snapshot.runtime.resources;
      if (snapshot.runtime.backend.contextState !== 'running' || resources.steadyPcm > 64 * 1024 * 1024 || resources.peakManagedPcm > 80 * 1024 * 1024 || resources.observedDecodeOvershootBytes !== 0 || snapshot.spatial.hrtfVoices !== 8 || snapshot.signalRms <= 0.0001) throw new Error('Native audio or resource budget invariant failed');
      report.samples.push({ elapsedSec, atUtc: new Date().toISOString(), heapAfterGc: { usedBytes: heap.usedSize, totalBytes: heap.totalSize }, osMemory: processMemory(browserServer.process().pid), snapshot });
      report.lastHeartbeatUtc = new Date().toISOString(); await save(); console.log(`Soak ${Math.floor(elapsedSec)}/${durationSec}s, scenes=${snapshot.sceneSwitches}, PCM=${resources.steadyPcm}, native HRTF=${snapshot.spatial.hrtfVoices}`); nextSample = elapsedSec + 30;
    }
    await pause(33);
  }
  const final = await page.evaluate(() => window.stressProbe.inspect()); const actualElapsedSec = (performance.now() - start) / 1000;
  if (final.audioTime - initial.audioTime < actualElapsedSec * 0.98) throw new Error('Audio clock did not advance with real elapsed time');
  const disposed = await page.evaluate(() => window.stressProbe.release());
  if (disposed.runtime.resources.steadyPcm || disposed.runtime.resources.reservedPcm || disposed.runtime.resources.pendingTasks || disposed.runtime.backend.voices || disposed.spatial.panners || disposed.contextState !== 'closed') throw new Error('Soak disposal did not recover owned resources');
  const sorted = controls.sort((a, b) => a - b);
  report.actualElapsedSec = actualElapsedSec; report.audioElapsedSec = final.audioTime - initial.audioTime; report.controlIterations = iterations; report.controlP95Ms = sorted[Math.floor(sorted.length * 0.95)];
  report.memoryTrend = { warmupExcludedSec: 600, heapBytesPerHour: slope(report.samples, (s) => s.heapAfterGc.usedBytes), browserProcessTreeRssBytesPerHour: slope(report.samples, (s) => s.osMemory.browserProcessTreeRssBytes), interpretation: 'Observed regression slope after warmup, not proof that all browser audio memory is visible or reclaimed; inspect trend before support approval' };
  report.disposed = disposed; report.status = stopRequested ? 'CANCELLED_BY_USER' : 'PASS'; report.qualifiesOneHour = !stopRequested && actualElapsedSec >= 3600; report.completedAtUtc = new Date().toISOString(); await save(); console.log(JSON.stringify({ status: report.status, actualElapsedSec, audioElapsedSec: report.audioElapsedSec, memoryTrend: report.memoryTrend }));
} catch (error) {
  report.status = stopRequested ? 'CANCELLED_BY_USER' : 'FAIL';
  const detail = String(error.message).replaceAll(resolve('.'), '<repo>');
  if (stopRequested) { report.terminationDetail = detail; report.reason = 'Stopped by operator; incomplete run is not one-hour evidence'; } else { report.error = detail; process.exitCode = 1; }
  await save(); console.log(detail);
} finally {
  if (browser) await browser.close(); if (browserServer) await browserServer.close();
  server.kill('SIGTERM'); await writeFile('reports/local/soak-server.log', serverOutput);
}
