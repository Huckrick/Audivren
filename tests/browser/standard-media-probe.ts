import { createMediaAudioRuntime } from '@audivren/runtime-web/standard-media';
import type { MediaAudioRuntime } from '@audivren/runtime-web/standard-media';
import type { RuntimeManifest, RuntimeBank, Result, StandardEventHandle, PreparationHandle } from '@audivren/contracts';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
let runtime: MediaAudioRuntime | undefined, context: AudioContext | undefined, analyser: AnalyserNode | undefined, handle: StandardEventHandle | undefined, prepared: PreparationHandle | undefined;
async function prepare() {
  context = new AudioContext(); const resume = context.resume(); analyser = context.createAnalyser(); const mute = context.createGain(); mute.gain.value = 0; analyser.connect(mute); mute.connect(context.destination);
  const catalog = await (await fetch('/m0/music/manifest.json')).json() as RuntimeManifest;
  const media = catalog.assets.find((a) => a.id === 6001)!;
  const variant = media.variants[0];
  const bytes = await (await fetch('/m0/audio/tone.wav')).arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((n) => n.toString(16).padStart(2, '0')).join('');
  const manifest: RuntimeManifest = { schemaVersion: 1, buildId: 'media-bank-native-1', runtimeRange: '>=0.1.0 <0.2.0', idMapVersion: 1, requiredFeatures: ['buffer', 'events', 'bus', 'media', 'loop'], mediaVariants: ['audio/wav', 'audio/ogg; codecs=opus'],
    assets: [{ ...media, variants: [{ ...variant, url: `music/${variant.url}` }] }, { id: 101, targetHash: hash, channels: 1, frames: 4800, sampleRateHz: 48000, loop: null, loadPolicy: 'resident', playbackMode: 'buffer', variants: [{ url: 'audio/tone.wav', mime: 'audio/wav', codec: 'pcm', bytes: bytes.byteLength }] }],
    sounds: [{ id: 201, type: 'single', assetId: 6001, gainDb: -3, pitchSemitones: 0 }, { id: 202, type: 'single', assetId: 101, gainDb: -6, pitchSemitones: 0 }],
    events: [{ id: 301, uniqueName: 'music.play', busId: 3, priority: 50, maxInstances: 1, cooldownMs: 0, actions: [{ op: 'play', soundId: 201, loop: true }] }, { id: 302, uniqueName: 'ui.play', busId: 4, priority: 50, maxInstances: 4, cooldownMs: 0, actions: [{ op: 'play', soundId: 202 }] }],
    params: [], buses: [{ id: 1, name: 'Master', parentId: null, gainDb: 0, mute: false }, ...[2, 3, 4].map((id) => ({ id, name: id === 3 ? 'Music' : `Bus${id}`, parentId: 1, gainDb: 0, mute: false }))], banks: [{ id: 401, buildId: 'media-bank-native-1', url: 'banks/401.json' }] };
  const banks: RuntimeBank[] = [{ schemaVersion: 1, buildId: manifest.buildId, id: 401, assets: [6001, 101], events: [301, 302], dependencies: [], budgetBytes: 1048576, unloadPolicy: 'stop' }];
  await resume; runtime = unwrap(createMediaAudioRuntime({ manifest, banks, context, output: analyser, baseUrl: new URL('/m0/', location.href).href })); unwrap(await runtime.unlock()); unwrap(await runtime.loadBank(401)); prepared = unwrap(await runtime.prepareEvent('music.play'));
}
const probe = {
  inspect: () => ({ runtime: runtime?.inspect(), state: handle?.state(), id: handle?.id }),
  post() { handle = unwrap(runtime!.postEvent('music.play')); return probe.inspect(); },
  postBuffer: () => unwrap(runtime!.postEvent('ui.play')).id,
  pause: () => handle?.pause(), resume: () => handle?.resume(),
  signal() { const a = new Float32Array(2048); analyser?.getFloatTimeDomainData(a); return a.reduce((n, v) => Math.max(n, Math.abs(v)), 0); },
  async unload() { prepared?.release(); unwrap(await runtime!.unloadBank(401)); runtime!.trimIdle(); return probe.inspect(); },
  async dispose() { unwrap(await runtime!.dispose()); if (context?.state !== 'closed') await context?.close(); analyser?.disconnect(); return probe.inspect(); },
};
declare global { interface Window { standardMediaProbe: typeof probe } }
window.standardMediaProbe = probe;
document.getElementById('standard-media-prepare')?.addEventListener('click', () => { void prepare().then(() => { document.getElementById('standard-media-status')!.textContent = 'READY'; }).catch((e: Error) => { document.getElementById('standard-media-status')!.textContent = e.message; }); });
document.getElementById('standard-media-play')?.addEventListener('click', () => { probe.post(); });
