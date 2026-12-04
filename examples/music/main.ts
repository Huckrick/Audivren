import { createMusicRuntime } from '@audivren/runtime-web/music';
import type { MusicRuntime, MusicRuntimeOptions } from '@audivren/runtime-web/music';
import type { MusicAsset, MusicHandle, MusicMode, Result } from '@audivren/contracts';
interface ManifestAsset { id: number; targetHash: string; frames: number; sampleRateHz: number; title: string; kind: string; actualAverageKbps: number; levelDeltaDb: number | null; variants: { url: string; mime: string; bytes: number }[] }
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = el('status'), report = el('report'), select = el<HTMLSelectElement>('track'), mode = el<HTMLSelectElement>('mode');
let assets: ManifestAsset[] = [], catalog: MusicAsset[] = [], runtime: MusicRuntime | undefined, context: AudioContext | undefined, analyser: AnalyserNode | undefined, output: GainNode | undefined, handle: MusicHandle | undefined, generation = 0, startedAt = 0, firstSignalMs: number | null = null, maxSignal = 0, raf = 0;
let last: ReturnType<MusicRuntime['inspect']> | undefined;
const silent = new URL(location.href).searchParams.get('automation') === '1';
function controls(on: boolean) { for (const id of ['play', 'pause', 'stop']) el<HTMLButtonElement>(id).disabled = !on; }
function snapshot() { return { ...(runtime?.inspect() ?? last), firstSignalMs, maxSignal, automatedMutedOutput: silent, humanListening: 'PENDING OWNER', gapless: false }; }
function refresh() {
  if (runtime && analyser) {
    const data = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(data); const peak = data.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
    maxSignal = Math.max(maxSignal, peak); if (firstSignalMs === null && startedAt && peak > 1e-5) firstSignalMs = performance.now() - startedAt;
    const track = runtime.inspect().media.tracks[0]; el('meter').textContent = `${track?.state ?? '无曲目'} · ${(track?.currentTimeSec ?? 0).toFixed(2)} s / 源时长 ${(track?.declaredDurationSec ?? 0).toFixed(2)} s · 峰值 ${peak.toFixed(6)}${track && !track.nativeDurationMatchesManifest ? ' · 浏览器时长估计不同，见记录' : ''}${silent ? ' · 自动检查输出静音' : ''}`;
    report.textContent = JSON.stringify(snapshot(), null, 2); raf = requestAnimationFrame(refresh);
  }
}
async function release() {
  const current = ++generation; cancelAnimationFrame(raf); const old = runtime, ctx = context, meter = analyser, gain = output; runtime = undefined; context = undefined; analyser = undefined; output = undefined; handle = undefined; controls(false);
  if (old) unwrap(await old.dispose());
  meter?.disconnect(); gain?.disconnect();
  if (ctx && ctx.state !== 'closed') await ctx.close();
  if (old && current === generation) last = old.inspect();
  if (current === generation) { report.textContent = JSON.stringify(snapshot(), null, 2); status.textContent = '已释放'; } return snapshot();
}
async function prepare(assetId = Number(select.value), selectedMode: MusicMode = mode.value as MusicMode, overrides: Partial<Pick<MusicRuntimeOptions, 'timeoutMs' | 'maxBlobBytes' | 'maxPeakEncodedBytes' | 'catalog'>> = {}) {
  const old = runtime, oldContext = context, oldAnalyser = analyser, oldOutput = output;
  const current = ++generation; cancelAnimationFrame(raf); controls(false); handle = undefined;
  const ctx = new AudioContext(); context = ctx;
  const meter = ctx.createAnalyser(); meter.fftSize = 2048; analyser = meter;
  const gain = ctx.createGain(); gain.gain.value = silent ? 0 : 1; output = gain; meter.connect(gain); gain.connect(ctx.destination);
  const result = createMusicRuntime({ baseUrl: './', catalog, mode: selectedMode, context: ctx, output: meter, ...overrides });
  if (!result.ok) { await ctx.close(); status.textContent = result.error.code; return result; }
  const audio = result.value; runtime = audio; const unlocked = audio.unlock(); status.textContent = '准备中…';
  try {
    if (old) unwrap(await old.dispose()); oldAnalyser?.disconnect(); oldOutput?.disconnect(); if (oldContext && oldContext.state !== 'closed') await oldContext.close();
    unwrap(await unlocked); unwrap(audio.setUserVolume(Number(el<HTMLInputElement>('volume').value), 0));
    const item = assets.find((a) => a.id === assetId); unwrap(audio.setMusicVolume(-(item?.levelDeltaDb ?? 0), 0));
    const prepared = await audio.prepareMusic(assetId);
    if (current !== generation) return { ok: false as const, error: { code: 'CANCELLED' as const } };
    if (!prepared.ok) { await release(); status.textContent = `准备失败：${prepared.error.code}。可释放后改选加载方式重试。`; return prepared; }
    handle = prepared.value; firstSignalMs = null; maxSignal = 0; startedAt = 0; controls(true); status.textContent = '已就绪：点击播放'; refresh(); return prepared;
  } catch (e) { if (current === generation) { await release(); status.textContent = e instanceof Error ? e.message : 'BACKEND_FAILED'; } return { ok: false as const, error: { code: 'BACKEND_FAILED' as const } }; }
}
async function play(loop = el<HTMLInputElement>('loop').checked, fadeMs = 50) {
  if (!runtime || !handle) return { ok: false as const, error: { code: 'MEDIA_NOT_READY' as const } };
  // Both calls happen before await so a real button gesture reaches the browser.
  const unlocked = runtime.unlock(); const playing = runtime.playMusic(handle, { loop, fadeMs });
  startedAt = performance.now(); unwrap(await unlocked); const result = await playing; status.textContent = result.ok ? '播放中' : `播放失败：${result.error.code}。请重新点击播放。`; return result;
}
function pause() { if (!runtime || !handle) return; const result = runtime.pauseMusic(handle); status.textContent = result.ok ? '已暂停' : result.error.code; return result; }
async function stop(fadeMs = 120) { if (!runtime || !handle) return; const result = await runtime.stopMusic(handle, fadeMs); status.textContent = result.ok ? '已停止，可从头播放' : result.error.code; return result; }
el('prepare').addEventListener('click', () => { void prepare(); }); el('play').addEventListener('click', () => { void play(); });
el('pause').addEventListener('click', pause); el('stop').addEventListener('click', () => { void stop(); }); el('release').addEventListener('click', () => { void release(); });
for (const input of [select, mode]) input.addEventListener('change', () => { void release(); });
el('volume').addEventListener('input', () => { const db = Number(el<HTMLInputElement>('volume').value); el('volume-value').textContent = `${db} dB`; runtime?.setUserVolume(db); });
el('download').addEventListener('click', () => { const url = URL.createObjectURL(new Blob([JSON.stringify({ checkedAt: new Date().toISOString(), browser: navigator.userAgent, ...snapshot() }, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'audivren-music-check.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 0); });
addEventListener('pagehide', () => { void release(); });
const ready = fetch('./manifest.json').then(async (r) => {
  if (!r.ok) throw new Error('清单读取失败'); const manifest = await r.json() as { assets: ManifestAsset[] }; assets = manifest.assets;
  catalog = assets.map((a) => ({ id: a.id, targetHash: a.targetHash, url: a.variants[0]!.url, bytes: a.variants[0]!.bytes, mime: a.variants[0]!.mime, durationSec: a.frames / a.sampleRateHz }));
  for (const a of assets) { const option = document.createElement('option'); option.value = String(a.id); option.textContent = `${a.title} · ${(a.variants[0]!.bytes / 1e6).toFixed(2)} MB · ${a.actualAverageKbps.toFixed(1)} kbps`; select.append(option); }
  el<HTMLButtonElement>('prepare').disabled = false; status.textContent = '选择曲目，然后准备'; return catalog;
}).catch((e: Error) => { status.textContent = e.message; throw e; });
const probe = { ready, prepare, play, pause, stop, release, snapshot, runtime: () => runtime, catalog: () => catalog };
declare global { interface Window { musicProbe: typeof probe } }
window.musicProbe = probe;
