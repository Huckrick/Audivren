import { createSpatialRuntime } from '@audivren/runtime-web/spatial';
import type { SpatialRuntime } from '@audivren/runtime-web/spatial';
import { createThreeAdapter } from '@audivren/adapter-three';
import type { Pose, Result } from '@audivren/contracts';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const pose = (x: number, reverse = false): Pose => ({ position: [x, 0, 0], forward: [0, 0, reverse ? 1 : -1], up: [0, 1, 0] });
const rms = (data: Float32Array) => Math.sqrt(data.slice(1000, 4000).reduce((s, n) => s + n * n, 0) / 3000);
async function offline(x: number, reverse: boolean, model: 'equalpower' | 'hrtf') {
  const context = new OfflineAudioContext(2, 14400, 48000);
  const audio = createSpatialRuntime({ context, baseUrl: new URL('/m0/', location.href).href });
  unwrap(await audio.prepareBuffer({ id: 101, url: 'audio/tone.wav', mime: 'audio/wav', maxBytes: 16000 }));
  unwrap(audio.defineEvent({ id: 301, assetId: 101, busId: 2, gainDb: 0, rate: 1, priority: 50, maxInstances: 32, cooldownMs: 0 }));
  const emitter = unwrap(audio.createEmitter({ model, refDistance: 1, maxDistance: 50, rolloff: 1 }));
  unwrap(audio.setListener(pose(0, reverse))); unwrap(audio.setEmitter(emitter, pose(x)));
  unwrap(audio.postEvent(301, { emitterId: emitter })); const during = audio.inspect();
  const result = await context.startRendering(); await pause(30);
  const values = { left: rms(result.getChannelData(0)), right: rms(result.getChannelData(1)), during };
  unwrap(await audio.dispose()); return { ...values, after: audio.inspect() };
}
let live: { context: AudioContext; runtime: SpatialRuntime; analyser: AnalyserNode; adapter: ReturnType<typeof createThreeAdapter>; emitters: { id: number; dispose(): void }[] } | undefined;
async function startHrtf() {
  const status = document.querySelector('#spatial-status')!;
  try {
    const context = new AudioContext({ sampleRate: 48000 }), analyser = context.createAnalyser(); analyser.connect(context.destination);
    const runtime = createSpatialRuntime({ context, output: analyser, baseUrl: new URL('/m0/', location.href).href, maxVoices: 16, maxHrtfVoices: 8 });
    const unlocked = runtime.unlock(); unwrap(await unlocked);
    unwrap(await runtime.prepareBuffer({ id: 101, url: 'audio/loop.wav', mime: 'audio/wav', maxBytes: 16000 }));
    unwrap(runtime.defineEvent({ id: 301, assetId: 101, busId: 2, gainDb: -24, rate: 1, priority: 50, maxInstances: 16, cooldownMs: 0, loop: { startSec: 0, endSec: 0.1 } }));
    const adapter = createThreeAdapter(runtime);
    const emitters = []; const posted = [];
    const object = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 1] }, updateWorldMatrix() {} };
    for (let i = 0; i < 9; i++) { const emitter = unwrap(adapter.bindEmitter(object, { model: 'hrtf', refDistance: 1, maxDistance: 50, rolloff: 1 })); emitters.push(emitter); posted.push(runtime.postEvent(301, { emitterId: emitter.id })); }
    live = { context, runtime, analyser, adapter, emitters }; await pause(500);
    status.textContent = 'HRTF PLAYING'; return { posted, inspect: runtime.inspect() };
  } catch (e) { status.textContent = `FAILED ${e instanceof Error ? e.message : 'unknown'}`; throw e; }
}
let started: Awaited<ReturnType<typeof startHrtf>> | undefined;
async function detach() {
  if (!live) throw new Error('No spatial fixture');
  const data = new Float32Array(live.analyser.fftSize); live.analyser.getFloatTimeDomainData(data);
  const signal = Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length);
  for (const e of live.emitters) e.dispose(); live.adapter.dispose();
  for (let i = 0; i < 200 && live.runtime.inspect().engine.instances; i++) await pause(5);
  const afterDetach = { runtime: live.runtime.inspect(), adapter: live.adapter.inspect() };
  unwrap(await live.runtime.dispose()); const disposed = live.runtime.inspect(); await live.context.close(); live.analyser.disconnect(); live = undefined;
  return { signal, afterDetach, disposed };
}
const probe = { offline, detach, started: () => started };
declare global { interface Window { spatialProbe: typeof probe } }
window.spatialProbe = probe;
document.querySelector('#spatial-play')?.addEventListener('click', () => { void startHrtf().then((r) => { started = r; }); });
