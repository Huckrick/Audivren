import * as THREE from 'three';
import { createSpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import type { SpatialMediaAudioRuntime } from '@audivren/runtime-web/standard-spatial-media';
import { createThreeAdapter } from '@audivren/adapter-three';
import { FetchAssetProvider, createProfilerSender } from '@audivren/host-web';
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
scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0.2, 0), 1.4, 0xdbeafe));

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
let handle: StandardEventHandle | undefined;
let adapter: ReturnType<typeof createThreeAdapter> | undefined;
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
  render();
  if (runtime && emitterId !== undefined) {
    runtime.setEmitter(emitterId, { position: [x, 0.5, z], forward: [0, 0, -1], up: [0, 1, 0] });
  }
}

xRange.addEventListener('input', syncEmitter);
zRange.addEventListener('input', syncEmitter);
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
        emitterId = unwrap(runtime.createEmitter({ model: 'equalpower', refDistance: 1, maxDistance: 30, rolloff: 1 }));
        adapter = createThreeAdapter(runtime);
        unwrap(adapter.bindListener(listenerObj));
        syncEmitter();
      }
      const eventName = eventSelect.value;
      if (!eventName) throw new Error('NO_EVENT');
      lease?.release();
      const cancel = new CancellationSource();
      lease = unwrap(await runtime.prepareEvent(eventName, cancel.token));
      handle = unwrap(runtime.postEvent(eventName, spatialToggle.checked && emitterId !== undefined ? { emitterId } : {}));
      telemetry.emitEvent('voice', 'POST_EVENT', `${eventName}${spatialToggle.checked ? ' (3D)' : ''}`, context?.currentTime ?? 0);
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
  if (handle) {
    handle.stop(50);
    statusEl.textContent = 'Stopped';
  }
});

async function releaseAll() {
  lease?.release();
  lease = undefined;
  adapter?.unbindListener();
  adapter = undefined;
  if (runtime) await runtime.dispose();
  if (context && context.state !== 'closed') await context.close();
  runtime = undefined;
  context = undefined;
  emitterId = undefined;
  handle = undefined;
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
