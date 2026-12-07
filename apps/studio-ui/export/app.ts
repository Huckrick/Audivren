import * as THREE from 'three';
import { createSpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import type { SpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import { createThreeAdapter } from '@audivren/adapter-three';
import { FetchAssetProvider, createProfilerSender, createSpatialTracker } from '@audivren/host-web';
import { CancellationSource } from '@audivren/runtime-core';
import type { PreparationHandle, Result, RuntimeBank, RuntimeManifest, StandardEventHandle } from '@audivren/contracts';

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const eventSelect = document.getElementById('event-select') as HTMLSelectElement;
const spatialToggle = document.getElementById('spatial-toggle') as HTMLInputElement;
const unlockBtn = document.getElementById('unlock-btn') as HTMLButtonElement;
const stopBtn = document.getElementById('stop-btn') as HTMLButtonElement;
const disposeBtn = document.getElementById('dispose-btn') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLElement;
const metricsEl = document.getElementById('metrics') as HTMLElement;
const buildMetaEl = document.getElementById('build-meta') as HTMLElement;
const xRange = document.getElementById('emitter-x') as HTMLInputElement;
const zRange = document.getElementById('emitter-z') as HTMLInputElement;
const volRange = document.getElementById('user-vol') as HTMLInputElement;
const xVal = document.getElementById('emitter-x-val') as HTMLElement;
const zVal = document.getElementById('emitter-z-val') as HTMLElement;
const volVal = document.getElementById('user-vol-val') as HTMLElement;
const listenerX = document.getElementById('listener-x') as HTMLInputElement;
const listenerZ = document.getElementById('listener-z') as HTMLInputElement;
const captureBtn = document.getElementById('capture-btn') as HTMLButtonElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x0b0d10, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(0, 9, 12);
camera.lookAt(0, 0, 0);
scene.add(new THREE.GridHelper(24, 24, 0x3b526b, 0x1e252d));
scene.add(new THREE.AmbientLight(0xc2d4ea, 2));
const dir = new THREE.DirectionalLight(0xffffff, 2.5);
dir.position.set(4, 8, 5);
scene.add(dir);

const listenerObj = new THREE.Object3D();
listenerObj.position.set(0, 0.5, 0);
scene.add(listenerObj);
listenerObj.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0.2, 0), 1.4, 0xdbeafe));

const emitterMesh = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.45, 1),
  new THREE.MeshStandardMaterial({ color: 0x2f9bff, metalness: 0.4, roughness: 0.25 }),
);
emitterMesh.position.set(3, 0.5, 0);
scene.add(emitterMesh);

const render = () => {
  const rect = canvas.getBoundingClientRect();
  renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
  camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
};
new ResizeObserver(render).observe(canvas);
render();

let manifest: RuntimeManifest | undefined;
let banks: RuntimeBank[] = [];
let runtime: SpatialMediaAudioRuntime | undefined;
let context: AudioContext | undefined;
let emitterId: number | undefined;
let lease: PreparationHandle | undefined;
const activeHandles = new Set<StandardEventHandle>();
let mediaHandle: StandardEventHandle | undefined;

function eventTraits(eventName: string): { hasSpatial: boolean; isMedia: boolean } {
  const ev = manifest?.events.find((e) => e.uniqueName === eventName);
  if (!manifest || !ev) return { hasSpatial: false, isMedia: false };
  const soundMap = new Map(manifest.sounds.map((s) => [s.id, s]));
  const assetMap = new Map(manifest.assets.map((a) => [a.id, a]));
  const seen = new Set<number>();
  let hasSpatial = false;
  let isMedia = false;
  const walk = (sid: number) => {
    if (seen.has(sid)) return;
    seen.add(sid);
    const s = soundMap.get(sid);
    if (!s) return;
    if (s.type === 'single') {
      const a = assetMap.get(s.assetId);
      if (!a) return;
      if (a.playbackMode === 'media') isMedia = true;
      else if (a.spatial !== false) hasSpatial = true;
    } else if (s.type === 'switch') {
      for (const b of s.branches) walk(b.soundId);
    } else {
      for (const c of s.children) walk(c);
    }
  };
  for (const act of ev.actions) {
    if (act.op === 'play') walk(act.soundId);
  }
  return { hasSpatial, isMedia };
}
let adapter: ReturnType<typeof createThreeAdapter> | undefined;
let tracker: ReturnType<typeof createSpatialTracker> | undefined;
const session = globalThis.crypto?.randomUUID?.() ?? `preview-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const telemetry = createProfilerSender('Exported three.js App');

async function initManifest() {
  const res = await fetch('./manifest.json');
  if (!res.ok) throw new Error('MANIFEST_LOAD_FAILED');
  manifest = (await res.json()) as RuntimeManifest;
  banks = await Promise.all(manifest.banks.map(async (b) => {
    const br = await fetch(`./${b.url}`);
    if (!br.ok) throw new Error('BANK_LOAD_FAILED');
    return (await br.json()) as RuntimeBank;
  }));
  eventSelect.innerHTML = '';
  for (const ev of manifest.events) {
    const opt = document.createElement('option');
    opt.value = ev.uniqueName;
    opt.textContent = ev.uniqueName;
    eventSelect.appendChild(opt);
  }
  buildMetaEl.textContent = `Build ${manifest.buildId} · ${manifest.events.length} events · Static 200-only`;
}

function syncEmitter() {
  const x = Number(xRange.value);
  const z = Number(zRange.value);
  xVal.textContent = `${x.toFixed(1)} m`;
  zVal.textContent = `${z.toFixed(1)} m`;
  emitterMesh.position.set(x, 0.5, z);
  listenerObj.position.x = Number(listenerX.value);
  listenerObj.position.z = Number(listenerZ.value);
  render();
  if (adapter) unwrap(adapter.update());
}

xRange.addEventListener('input', syncEmitter);
zRange.addEventListener('input', syncEmitter);
listenerX.addEventListener('input', syncEmitter);
listenerZ.addEventListener('input', syncEmitter);
captureBtn.addEventListener('click', () => {
  if (!tracker) return;
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(tracker.capture(), null, 2)], { type: 'application/json' }));
  link.href = url;
  link.download = 'audivren-spatial-snapshot.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
volRange.addEventListener('input', () => {
  const db = Number(volRange.value);
  volVal.textContent = `${db} dB`;
  if (runtime) runtime.setUserVolume(db);
});

let preparing = false;
unlockBtn.addEventListener('click', () => {
  if (preparing) return;
  preparing = true;
  unlockBtn.disabled = true;
  void (async () => {
    try {
      if (!manifest) await initManifest();
      if (!runtime || !context) {
        context = new AudioContext();
        await context.resume();
        runtime = unwrap(createSpatialMediaAudioRuntime({
          manifest: manifest!,
          banks,
          context,
          assets: new FetchAssetProvider(new URL('./', location.href).href),
          resolveMediaURL: (path) => `./${path}`,
          media: { mode: 'direct' },
        }));
        unwrap(await runtime.unlock());
        unwrap(runtime.setUserVolume(Number(volRange.value)));
        for (const bank of banks) unwrap(await runtime.loadBank(bank.id));
        tracker = createSpatialTracker(runtime, 'Exported three.js App', session);
        adapter = createThreeAdapter(tracker.control);
        unwrap(adapter.bindListener(listenerObj));
        tracker.nameListener('Listener Rig');
        emitterId = unwrap(adapter.bindEmitter(emitterMesh, { model: 'equalpower', refDistance: 1, maxDistance: 30, rolloff: 1 })).id;
        tracker.nameEmitter(emitterId, 'Scene Emitter');
        syncEmitter();
        captureBtn.disabled = false;
      }
      const eventName = eventSelect.value;
      if (!eventName) throw new Error('NO_EVENT');
      const traits = eventTraits(eventName);
      if (traits.isMedia && mediaHandle) {
        mediaHandle.stop(0);
        activeHandles.delete(mediaHandle);
        mediaHandle = undefined;
      }
      lease?.release();
      const cancel = new CancellationSource();
      lease = unwrap(await runtime.prepareEvent(eventName, cancel.token));
      const use3d = spatialToggle.checked && traits.hasSpatial && emitterId !== undefined;
      const posted = unwrap(runtime.postEvent(eventName, use3d ? { emitterId } : {}));
      for (const h of [...activeHandles]) {
        if (h.state() === 'Ended' || h.state() === 'Failed' || h.state() === 'Cancelled') activeHandles.delete(h);
      }
      if (posted.state() !== 'Ended') {
        activeHandles.add(posted);
        if (traits.isMedia) mediaHandle = posted;
      }
      telemetry.emitEvent('voice', 'POST_EVENT', `${eventName}${use3d ? ' (3D)' : ''}`, context?.currentTime ?? 0);
      statusEl.textContent = `Playing ${eventName}`;
    } catch (e) {
      statusEl.textContent = e instanceof Error ? e.message : String(e);
    } finally {
      preparing = false;
      unlockBtn.disabled = false;
    }
  })();
});

stopBtn.addEventListener('click', () => {
  if (activeHandles.size > 0) {
    for (const h of activeHandles) h.stop(50);
    activeHandles.clear();
    mediaHandle = undefined;
    statusEl.textContent = 'Stopped';
  }
});

async function releaseAll() {
  lease?.release();
  lease = undefined;
  adapter?.dispose();
  adapter = undefined;
  tracker?.clear();
  tracker = undefined;
  captureBtn.disabled = true;
  if (runtime) await runtime.dispose();
  if (context && context.state !== 'closed') await context.close();
  runtime = undefined;
  context = undefined;
  emitterId = undefined;
  activeHandles.clear();
  mediaHandle = undefined;
}

disposeBtn.addEventListener('click', () => {
  void releaseAll().then(() => {
    statusEl.textContent = 'Released all audio resources';
  });
});

const metricsTimer = setInterval(() => {
  const s = runtime?.inspect();
  if (s) {
    metricsEl.textContent = `Voices: ${s.engine.physicalVoices}/${s.engine.logicalVoices} · PCM: ${(s.resources.steadyPcm / 1024).toFixed(1)} KiB`;
    telemetry.emitMetrics({
      physicalVoices: s.engine.physicalVoices,
      logicalVoices: s.engine.logicalVoices,
      steadyPcm: s.resources.steadyPcm,
      peakManagedPcm: s.resources.peakManagedPcm,
      loadedBanks: s.banks.filter((b) => b.state === 'Ready').length,
      sampleRateHz: context?.sampleRate ?? 48000,
      ...(tracker ? { spatial: tracker.capture() } : {}),
    });
  } else {
    metricsEl.textContent = 'Voices: 0 · PCM: 0 KiB';
  }
}, 250);

window.addEventListener('pagehide', () => {
  clearInterval(metricsTimer);
  telemetry.dispose();
  void releaseAll();
});

void initManifest().catch((e) => {
  statusEl.textContent = e instanceof Error ? e.message : String(e);
});
