import { createAudioRuntime } from '@audivren/runtime-web/standard';
import type { AudioRuntime } from '@audivren/runtime-web/standard';
import type { RuntimeManifest, RuntimeBank, Result, StandardEventHandle } from '@audivren/contracts';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
async function fixture(filter = false, loop = false) {
  const bytes = await (await fetch('/m0/audio/tone.wav')).arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice(0)))].map((n) => n.toString(16).padStart(2, '0')).join('');
  const manifest: RuntimeManifest = {
    schemaVersion: 1, buildId: 'standard-browser-1', runtimeRange: '>=0.1.0 <0.2.0', idMapVersion: 1, requiredFeatures: ['buffer', 'events', 'bus', 'layer', ...(filter ? ['filter', 'rtpc'] : [])], mediaVariants: ['audio/wav'],
    assets: [101, 102].map((id) => ({ id, targetHash: hash, frames: 4800, sampleRateHz: 48000, channels: 1, loop: null, trimDb: -4, loadPolicy: 'resident', playbackMode: 'buffer', variants: [{ url: 'audio/tone.wav', mime: 'audio/wav', bytes: bytes.byteLength, codec: 'pcm' }] })),
    sounds: [{ id: 201, type: 'single', assetId: 101, gainDb: -6, pitchSemitones: 0 }, { id: 202, type: 'single', assetId: 102, gainDb: -6, pitchSemitones: 0 }, { id: 203, type: 'layer', children: [201, 202], gainDb: -5, pitchSemitones: 0 }],
    events: [{ id: 301, uniqueName: 'layer.play', busId: 2, gainDb: -3, priority: 50, maxInstances: 32, cooldownMs: 0, actions: [{ op: 'play', soundId: filter || loop ? 201 : 203, ...(loop ? { loop: true } : {}) }], ...(filter ? { bindings: [{ parameterId: 501, target: 'filter' }] } : {}) }],
    params: filter ? [{ id: 501, type: 'rtpc', name: 'Cutoff', scope: 'global', default: 0, smoothingMs: 0, range: { min: 0, max: 1 }, unit: 'ratio', curve: [{ input: 0, output: 100 }, { input: 1, output: 100 }] }] : [],
    buses: [{ id: 1, name: 'Master', parentId: null, gainDb: 0, mute: false }, ...[2, 3, 4].map((id) => ({ id, name: `Bus${id}`, parentId: 1, gainDb: 0, mute: false }))], banks: [{ id: 401, buildId: 'standard-browser-1', url: 'banks/401.json' }],
  };
  const banks: RuntimeBank[] = [{ schemaVersion: 1, buildId: manifest.buildId, id: 401, assets: [101, 102], events: [301], dependencies: [], budgetBytes: 1048576, unloadPolicy: 'stop' }];
  return { manifest, banks, bytes };
}
async function offline(filter = false) {
  const data = await fixture(filter), context = new OfflineAudioContext(1, 4800, 48000), reference = await context.decodeAudioData(data.bytes.slice(0));
  const runtime = unwrap(createAudioRuntime({ ...data, context, baseUrl: new URL('/m0/', location.href).href }));
  unwrap(await runtime.loadBank(401)); unwrap(runtime.setBusVolume(2, -3, 0)); unwrap(runtime.setUserVolume(-6, 0)); unwrap(runtime.postEvent('layer.play'));
  const started = runtime.inspect(), audio = await context.startRendering();
  const rms = (data: Float32Array) => Math.sqrt(data.slice(1000, 4000).reduce((n, v) => n + v * v, 0) / 3000);
  const ratio = rms(audio.getChannelData(0)) / rms(reference.getChannelData(0)); unwrap(await runtime.dispose());
  return { ratio, started, disposed: runtime.inspect(), scope: 'actual OfflineAudioContext PCM, no soundcard quality approval' };
}
let runtime: AudioRuntime | undefined, context: AudioContext | undefined, analyser: AnalyserNode | undefined, handle: StandardEventHandle | undefined;
async function live() {
  context = new AudioContext(); const resume = context.resume(); analyser = context.createAnalyser(); const mute = context.createGain(); mute.gain.value = 0; analyser.connect(mute); mute.connect(context.destination);
  const data = await fixture(false, true); await resume;
  runtime = unwrap(createAudioRuntime({ ...data, context, output: analyser, baseUrl: new URL('/m0/', location.href).href })); unwrap(await runtime.unlock()); unwrap(await runtime.loadBank(401)); handle = unwrap(runtime.postEvent('layer.play')); return runtime.inspect();
}
const probe = {
  offline,
  inspect: () => ({ runtime: runtime?.inspect(), state: handle?.state() }),
  signal: () => { const values = new Float32Array(2048); analyser?.getFloatTimeDomainData(values); return values.reduce((n, v) => Math.max(n, Math.abs(v)), 0); },
  pause: () => handle?.pause(), resume: () => handle?.resume(),
  async release() { if (runtime) unwrap(await runtime.dispose()); if (context?.state !== 'closed') await context?.close(); analyser?.disconnect(); return probe.inspect(); },
};
declare global { interface Window { standardProbe: typeof probe } }
window.standardProbe = probe;
document.getElementById('standard-play')?.addEventListener('click', () => { void live().then(() => { document.getElementById('standard-status')!.textContent = 'PLAYING'; }).catch((e: Error) => { document.getElementById('standard-status')!.textContent = e.message; }); });
