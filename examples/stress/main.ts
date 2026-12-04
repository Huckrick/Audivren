import type { EventHandle, Pose, Result, RuntimeBank, RuntimeManifest } from '@audivren/contracts';
import { CancellationSource, SpatialScene } from '@audivren/runtime-core';
import { createManagedRuntime } from '@audivren/runtime-web/managed';
import type { ManagedRuntime } from '@audivren/runtime-web/managed';
import { WebSpatialAudio } from '@audivren/backend-web/spatial';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const root = new URL('./', import.meta.url).href;
const readJson = async <T>(url: string): Promise<T> => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as T; };
const dataset = readJson<RuntimeManifest>(`${root}manifest.json`).then(async (manifest) => ({ manifest, banks: await Promise.all(manifest.banks.map((b) => readJson<RuntimeBank>(`${root}${b.url}`))) }));
let runtime: ManagedRuntime | undefined, context: AudioContext | undefined, analyser: AnalyserNode | undefined, mute: GainNode | undefined, spatial: WebSpatialAudio | undefined;
let scene = new SpatialScene(); const poses: Pose[] = []; let currentBank = 3002; let generation = 0; let switches = 0; let userVoices: EventHandle[] = [];
const quantile = (values: number[], q: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))] ?? 0;
function controls(enabled: boolean) { for (const id of ['play', 'switch', 'stairs', 'burst']) element<HTMLButtonElement>(id).disabled = !enabled; }
function signal() { if (!analyser) return 0; const data = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(data); return Math.sqrt(data.reduce((s, n) => s + n * n, 0) / data.length); }
function inspect() { return { runtime: runtime?.inspect(), spatial: spatial?.inspect(), audioTime: context?.currentTime, signalRms: signal(), sceneSwitches: switches }; }
async function initialize() {
  const data = await dataset; if (runtime) return inspect();
  context = new AudioContext({ sampleRate: 48000 }); analyser = context.createAnalyser(); mute = context.createGain(); mute.gain.value = element<HTMLInputElement>('mute').checked ? 0 : 1; analyser.connect(mute); mute.connect(context.destination);
  const audio = unwrap(createManagedRuntime({ ...data, context, output: analyser, baseUrl: root, maxVoices: 64, limits: { idleCacheBytes: 0 }, spatial: (ctx) => { spatial = new WebSpatialAudio(ctx, 8); return spatial; } })); runtime = audio;
  // initialize is invoked by the click handler after dataset has already loaded.
  unwrap(await audio.unlock()); unwrap(audio.setUserVolume(-24, 0));
  scene = new SpatialScene(); poses.length = 0;
  for (let i = 0; i < 64; i++) { const pose: Pose = { position: [Math.cos(i) * 3, 0, Math.sin(i) * 3], forward: [0, 0, -1], up: [0, 1, 0] }; poses.push(pose); unwrap(scene.add(i + 1, { model: i < 8 ? 'hrtf' : 'equalpower', refDistance: 1, maxDistance: 50, rolloff: 1 })); unwrap(scene.setEmitter(i + 1, pose)); unwrap(spatial!.addEmitter(i + 1, i < 8 ? 'hrtf' : 'equalpower')); const e = scene.get(i + 1)!; unwrap(spatial!.setEmitter(i + 1, e.pose, context.currentTime, scene.attenuation(i + 1))); }
  unwrap(spatial!.setListener(scene.listener, context.currentTime));
  unwrap(await audio.loadBank(3001)); unwrap(await audio.loadBank(3002)); currentBank = 3002; controls(true); element('status').textContent = 'READY'; return inspect();
}
async function waitEmpty() { for (let i = 0; i < 1000; i++) { if (!runtime || runtime.inspect().engine.instances === 0) return; await pause(5); } throw new Error('Native voices did not end'); }
async function stopUsers() { for (const h of userVoices) unwrap(h.stop(0)); userVoices = []; await waitEmpty(); }
async function nextScene() {
  if (!runtime) throw new Error('Not initialized'); const next = 3002 + (currentBank - 3002 + 1) % 10;
  unwrap(await runtime.unloadBank(currentBank)); unwrap(await runtime.loadBank(next)); currentBank = next; switches++;
  return inspect();
}
async function sceneSwitches(count = 100) {
  const started = performance.now(); for (let i = 0; i < count; i++) await nextScene();
  await pause(20); const result = { count, elapsedMs: performance.now() - started, snapshot: inspect() }; return result;
}
async function burst(count = 10000) {
  if (!runtime) throw new Error('Not initialized'); await stopUsers();
  const lease = unwrap(await runtime.prepareEvent(1014, new CancellationSource().token, 3001));
  const samples: number[] = []; const warmup = 64; let total = 0;
  for (let batch = 0; total < count + warmup; batch++) {
    const handles = [];
    for (let i = 0; i < 32 && total < count + warmup; i++, total++) { const before = performance.now(); const handle = unwrap(runtime.postEvent(1014, { bankId: 3001 })); const ms = performance.now() - before; if (total >= warmup) samples.push(ms); handles.push(handle); }
    for (const h of handles) unwrap(h.stop(0)); await waitEmpty();
  }
  lease.release(); return { count: samples.length, warmup, p50Ms: quantile(samples, 0.5), p95Ms: quantile(samples, 0.95), maxMs: Math.max(...samples), snapshot: inspect() };
}
function moveEmitters(phase: number, count = 32) {
  if (!context || !spatial) throw new Error('Not initialized');
  for (let i = 0; i < count; i++) { const p = poses[i]!; const position = p.position as [number, number, number]; position[0] = Math.cos(phase + i) * 3; position[2] = Math.sin(phase + i) * 3; unwrap(scene.setEmitter(i + 1, p)); const e = scene.get(i + 1)!; unwrap(spatial.setEmitter(i + 1, e.pose, context.currentTime, scene.attenuation(i + 1))); }
}
async function stairs() {
  if (!runtime) throw new Error('Not initialized'); await stopUsers(); const stages = [];
  for (const voices of [8, 16, 32, 64]) {
    const handles = []; for (let i = 0; i < voices; i++) handles.push(unwrap(runtime.postEvent(1014, { bankId: 3001, emitterId: i + 1 })));
    await pause(100); const snapshot = inspect(); const timings = [];
    for (let i = 0; i < 1100; i++) { const start = performance.now(); moveEmitters(i / 100, Math.min(32, voices)); if (i >= 100) timings.push(performance.now() - start); }
    stages.push({ voices, controlWarmup: 100, controlSamples: timings.length, controlP50Ms: quantile(timings, 0.5), controlP95Ms: quantile(timings, 0.95), snapshot });
    for (const h of handles) unwrap(h.stop(0)); await waitEmpty();
  }
  return { stages, after: inspect(), meaning: 'Measured main-thread control calls + actual native live graph; not device output latency or DSP callback CPU' };
}
async function overBudget() {
  if (!runtime) throw new Error('Not initialized'); const data = await dataset; const held = [];
  for (const b of data.banks) unwrap(await runtime.loadBank(b.id));
  const outcomes: Record<string, number> = {};
  for (const e of data.manifest.events) { const result = await runtime.prepareEvent(e.id, new CancellationSource().token); const key = result.ok ? 'ready' : result.error.code; outcomes[key] = (outcomes[key] ?? 0) + 1; if (result.ok) held.push(result.value); }
  const snapshot = inspect(); for (const h of held) h.release(); for (const b of data.banks) if (b.id !== 3001) unwrap(await runtime.unloadBank(b.id)); unwrap(await runtime.loadBank(currentBank));
  return { outcomes, heldSnapshot: snapshot, after: inspect() };
}
async function soakStep() { await nextScene(); if (!runtime) throw new Error('Not initialized'); const data = await dataset; const bank = data.banks.find((b) => b.id === currentBank)!; const event = bank.events.find((id) => id >= 1015 && id <= 1200)!; const lease = unwrap(await runtime.prepareEvent(event, new CancellationSource().token, currentBank)); const handle = unwrap(runtime.postEvent(event, { bankId: currentBank })); lease.release(); await pause(40); unwrap(handle.stop(0)); return inspect(); }
function startContinuous() { if (!runtime) throw new Error('Not initialized'); for (let i = 0; i < 8; i++) userVoices.push(unwrap(runtime.postEvent(1014, { bankId: 3001, emitterId: i + 1 }))); return inspect(); }
async function release() {
  generation++; controls(false); const old = runtime, oldContext = context; runtime = undefined;
  if (old) unwrap(await old.dispose()); if (oldContext && oldContext.state !== 'closed') await oldContext.close(); analyser?.disconnect(); mute?.disconnect(); scene.clear();
  const result = { runtime: old?.inspect(), spatial: spatial?.inspect(), contextState: oldContext?.state }; context = undefined; analyser = undefined; mute = undefined; spatial = undefined; userVoices = [];
  element('metrics').textContent = JSON.stringify(result, null, 2); element('status').textContent = 'DISPOSED'; return result;
}
const probe = { initialize, inspect, sceneSwitches, burst, stairs, overBudget, soakStep, startContinuous, moveEmitters, release };
declare global { interface Window { stressProbe: typeof probe } }
window.stressProbe = probe;
const execute = (task: () => Promise<unknown>) => { const current = generation; controls(false); void task().then((result) => { if (current === generation) { element('result').textContent = JSON.stringify(result, null, 2); controls(true); } }).catch((e: Error) => { element('status').textContent = `FAILED ${e.message}`; }); };
element('start').addEventListener('click', () => { execute(initialize); }); element('switch').addEventListener('click', () => { execute(nextScene); }); element('stairs').addEventListener('click', () => { execute(stairs); }); element('burst').addEventListener('click', () => { execute(() => burst()); });
element('play').addEventListener('click', () => { if (runtime) userVoices.push(unwrap(runtime.postEvent(1014, { bankId: 3001, emitterId: 1 }))); }); element('release').addEventListener('click', () => { void release(); }); element('mute').addEventListener('change', () => { if (mute) mute.gain.value = element<HTMLInputElement>('mute').checked ? 0 : 1; });
const timer = setInterval(() => { if (runtime) element('metrics').textContent = JSON.stringify(inspect(), null, 2); }, 250);
addEventListener('pagehide', () => { clearInterval(timer); void release(); });
void dataset.then(() => { element<HTMLButtonElement>('start').disabled = false; element('status').textContent = '计划已载入，等待手势'; }).catch((e: Error) => { element('status').textContent = e.message; });
