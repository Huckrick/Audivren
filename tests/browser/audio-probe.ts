import { createBufferRuntime } from '@audivren/runtime-web';
import type { BufferRuntime } from '@audivren/runtime-web';
import type { EventHandle, Result } from '@audivren/contracts';
import { GainAutomation } from '../../packages/backend-web/src/gain.js';

const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function settled(check: () => boolean) { for (let i = 0; i < 300; i++) { if (check()) return; await pause(5); } throw new Error('Real audio lifecycle timeout'); }
const rms = (data: Float32Array, from: number, to: number) => Math.sqrt(data.slice(from, to).reduce((sum, x) => sum + x * x, 0) / (to - from));

async function offline(fade: boolean) {
  const context = new OfflineAudioContext(1, 14400, 48000);
  const audio = createBufferRuntime({ context, baseUrl: new URL('/m0/', location.href).href });
  unwrap(await audio.prepareBuffer({ id: 101, url: 'audio/tone.wav', mime: 'audio/wav', maxBytes: 16000 }));
  unwrap(audio.setBusVolume(2, -6.020599913, 0)); unwrap(audio.setUserVolume(-6.020599913, 0));
  unwrap(audio.defineEvent({ id: 301, assetId: 101, busId: 2, gainDb: -6.020599913, rate: 1, priority: 50, maxInstances: 2, cooldownMs: 0 }));
  const handle = unwrap(audio.postEvent(301)); if (fade) unwrap(handle.stop(50));
  const rendered = await context.startRendering();
  await settled(() => audio.inspect().engine.instances === 0);
  const data = rendered.getChannelData(0);
  const output = { rmsEarly: rms(data, 480, 1440), rmsLate: rms(data, 2880, 3840), rmsSilence: rms(data, 6000, 12000), state: handle.state(), beforeDispose: audio.inspect() };
  unwrap(await audio.dispose());
  return { ...output, afterDispose: audio.inspect() };
}
async function ramp() {
  const context = new OfflineAudioContext(1, 9600, 48000);
  const buffer = context.createBuffer(1, 9600, 48000); buffer.getChannelData(0).fill(0.5);
  const source = context.createBufferSource(); source.buffer = buffer;
  const gain = new GainAutomation(context.createGain()); source.connect(gain.node); gain.node.connect(context.destination);
  gain.set(0, 0, 100); gain.set(0.5, 0.05, 50); source.start();
  const result = await context.startRendering(); source.disconnect(); gain.node.disconnect();
  const data = result.getChannelData(0); return { at25ms: data[1200], at75ms: data[3600] };
}
let live: { runtime: BufferRuntime; context: AudioContext; analyser: AnalyserNode; handle?: EventHandle } | undefined;
async function initializeLive() {
  const context = new AudioContext({ sampleRate: 48000 }); const analyser = context.createAnalyser(); analyser.fftSize = 2048; analyser.connect(context.destination);
  const runtime = createBufferRuntime({ context, output: analyser, baseUrl: new URL('/m0/', location.href).href });
  live = { runtime, context, analyser };
  unwrap(await runtime.prepareBuffer({ id: 101, url: 'audio/tone.wav', mime: 'audio/wav', maxBytes: 16000 }));
  unwrap(runtime.defineEvent({ id: 301, assetId: 101, busId: 2, gainDb: -12, rate: 1, priority: 50, maxInstances: 32, cooldownMs: 0, loop: { startSec: 0, endSec: 0.1 } }));
  return { state: context.state, beforeGesture: runtime.postEvent(301) };
}
async function startLive() {
  if (!live) throw new Error('Live fixture missing');
  const status = document.getElementById('audio-status');
  try {
    const unlocked = live.runtime.unlock(); if (status) status.textContent = 'RUNNING'; unwrap(await unlocked);
    live.handle = unwrap(live.runtime.postEvent(301)); await pause(200);
    if (status) status.textContent = 'PLAYING';
  } catch (e) { if (status) status.textContent = `FAILED ${e instanceof Error ? e.message : 'unknown'}`; }
}
async function liveSignal() {
  if (!live) throw new Error('Live fixture missing');
  const data = new Float32Array(live.analyser.fftSize); live.analyser.getFloatTimeDomainData(data);
  return { rms: rms(data, 0, data.length), handleState: live.handle?.state(), inspect: live.runtime.inspect() };
}
async function stopLive() {
  if (!live?.handle) throw new Error('Live voice missing');
  unwrap(live.handle.stop(30)); unwrap(live.handle.stop(0)); await settled(() => live!.runtime.inspect().engine.instances === 0);
  return { state: live.handle.state(), inspect: live.runtime.inspect() };
}
async function closeLive() {
  if (!live) throw new Error('Live fixture missing');
  await live.context.close(); await settled(() => live!.runtime.inspect().engine.instances === 0);
  const result = { post: live.runtime.postEvent(301), prepareAfterClose: await live.runtime.prepareBuffer({ id: 101, url: 'audio/tone.wav', mime: 'audio/wav', maxBytes: 16000 }), handle: live.handle?.state(), inspect: live.runtime.inspect() };
  unwrap(await live.runtime.dispose()); live.analyser.disconnect(); live = undefined; return result;
}
async function disposeLive() {
  if (!live) throw new Error('Live fixture missing');
  unwrap(await live.runtime.dispose());
  const result = { contextState: live.context.state, inspect: live.runtime.inspect() };
  await live.context.close(); live.analyser.disconnect(); live = undefined; return result;
}
let autoplayResult: Awaited<ReturnType<typeof initializeLive>> | undefined;
const probe = { offline, ramp, initializeLive, startLive, liveSignal, stopLive, closeLive, disposeLive, autoplayResult: () => autoplayResult };
declare global { interface Window { bufferProbe: typeof probe } }
window.bufferProbe = probe;
document.getElementById('audio-play')?.addEventListener('click', () => { void startLive(); });
// Run in document loading, before automation evaluation can grant a user gesture.
if (new URL(location.href).searchParams.has('autoplay')) void initializeLive().then((result) => { autoplayResult = result; });
