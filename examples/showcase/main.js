import * as THREE from 'three';
import { createSpatialAudioRuntime } from '@audivren/runtime-web/standard-spatial';
import { createThreeAdapter } from '@audivren/adapter-three';
import {
  FetchAssetProvider,
  readRuntimeDocuments,
  attachPageLifecycle,
  createProfilerSender,
} from '@audivren/host-web';

const $ = (sel) => document.querySelector(sel);
const canvas = $('#scene');
const statusEl = $('#status');
const metricsEl = $('#metrics');
const btnInit = $('#btn-init');
const btnStop = $('#btn-stop');
const btnDispose = $('#btn-dispose');
const btnSwitch = $('#ev-switch');
const btnLayer = $('#ev-layer');
const btnDrone = $('#ev-drone');
const modelSelect = $('#model');
const orbitToggle = $('#orbit');
const xRange = $('#emitter-x');
const zRange = $('#emitter-z');
const yawRange = $('#listener-yaw');
const xVal = $('#x-val');
const zVal = $('#z-val');
const yawVal = $('#yaw-val');
const surfaceSelect = $('#surface');
const rtpcRange = $('#rtpc-intensity');
const rtpcVal = $('#rtpc-val');
const volRange = $('#user-vol');
const volVal = $('#vol-val');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x090c11, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
camera.position.set(0, 8.5, 11.5);
camera.lookAt(0, 0, 0);

const grid = new THREE.GridHelper(20, 20, 0x334155, 0x1e293b);
scene.add(grid);
scene.add(new THREE.AmbientLight(0xdbeafe, 1.8));
const dirLight = new THREE.DirectionalLight(0xffffff, 2.2);
dirLight.position.set(4, 9, 6);
scene.add(dirLight);

const listenerObj = new THREE.Object3D();
listenerObj.position.set(0, 0.4, 0);
const listenerArrow = new THREE.ArrowHelper(
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, 0, 0),
  1.4,
  0x38bdf8,
);
listenerObj.add(listenerArrow);
scene.add(listenerObj);

const emitterGeo = new THREE.IcosahedronGeometry(0.42, 1);
const emitterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.35, roughness: 0.25 });
const emitterMesh = new THREE.Mesh(emitterGeo, emitterMat);
emitterMesh.position.set(2.5, 0.4, 0);
scene.add(emitterMesh);

const resizeScene = () => {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
};
const ro = new ResizeObserver(resizeScene);
ro.observe(canvas);
resizeScene();

const unwrap = (r) => {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

let context = null;
let runtime = null;
let adapter = null;
let emitterBinding = null;
let droneHandle = null;
const terminal = (handle) => ['Ended', 'Failed', 'Cancelled'].includes(handle.state());
let detachLifecycle = null;
const activeHandles = new Set();
const profiler = createProfilerSender('Audivren Showcase');

function setUiEnabled(ready) {
  btnStop.disabled = !ready;
  btnDispose.disabled = !ready;
  btnSwitch.disabled = !ready;
  btnLayer.disabled = !ready;
  btnDrone.disabled = !ready;
}

function bindSpatialEmitter() {
  if (!runtime || !adapter) return;
  emitterBinding?.dispose();
  emitterBinding = unwrap(
    adapter.bindEmitter(emitterMesh, {
      model: modelSelect.value,
      refDistance: 1.2,
      maxDistance: 28,
      rolloff: 1.0,
    }),
  );
  unwrap(runtime.setSwitch('Material', surfaceSelect.value, { emitterId: emitterBinding.id }));
  adapter.update();
}

async function initRuntime() {
  if (runtime) return;
  btnInit.disabled = true;
  statusEl.textContent = 'Loading manifest & banks...';
  try {
    context = new AudioContext();
    await context.resume();
    const provider = new FetchAssetProvider(new URL('./', location.href).href);
    const docs = unwrap(await readRuntimeDocuments(provider, 'manifest.json'));

    runtime = unwrap(
      createSpatialAudioRuntime({
        manifest: docs.manifest,
        banks: docs.banks,
        context,
        assets: provider,
        baseUrl: new URL('./', location.href).href,
      }),
    );

    unwrap(await runtime.unlock());
    unwrap(await runtime.loadBank('showcase'));
    unwrap(runtime.setUserVolume(Number(volRange.value), 0));
    const initIntensity = Number(rtpcRange.value);
    unwrap(runtime.setRTPC('Intensity', initIntensity));
    unwrap(runtime.setRTPC('FilterHz', 500 + initIntensity * 13500));

    adapter = createThreeAdapter(runtime, { unitsPerMeter: 1 });
    unwrap(adapter.bindListener(listenerObj));
    bindSpatialEmitter();

    detachLifecycle = attachPageLifecycle({
      context,
      activeHandles: () => activeHandles,
    });

    profiler.emitEvent('event', 'SHOWCASE_READY', `build=${docs.manifest.buildId}`, context.currentTime);
    statusEl.textContent = `Ready · Build ${docs.manifest.buildId} · 200-only Static`;
    setUiEnabled(true);
  } catch (err) {
    await disposeAll();
    statusEl.textContent = `Init failed: ${err instanceof Error ? err.message : String(err)}`;
    btnInit.disabled = false;
  }
}

async function disposeAll() {
  detachLifecycle?.();
  detachLifecycle = null;
  activeHandles.clear();
  droneHandle = null;
  emitterBinding?.dispose();
  emitterBinding = null;
  adapter?.dispose();
  adapter = null;
  if (runtime) {
    await runtime.dispose();
    runtime = null;
  }
  if (context && context.state !== 'closed') {
    await context.close();
  }
  context = null;
  setUiEnabled(false);
  btnInit.disabled = false;
  statusEl.textContent = 'Audio released';
  metricsEl.textContent = 'Released cleanly';
}

btnInit.addEventListener('click', () => { void initRuntime(); });

btnStop.addEventListener('click', () => {
  for (const h of activeHandles) h.stop(60);
  activeHandles.clear();
  droneHandle = null;
  profiler.emitEvent('voice', 'STOP_ALL', 'User stop', context?.currentTime ?? 0);
  statusEl.textContent = 'Stopped active voices';
});

btnDispose.addEventListener('click', () => { void disposeAll(); });

btnSwitch.addEventListener('click', () => {
  if (!runtime || !emitterBinding) return;
  const res = runtime.postEvent('sfx.impact', {
    emitterId: emitterBinding.id,
  });
  if (res.ok) {
    activeHandles.add(res.value);
    profiler.emitEvent('event', 'POST_EVENT', `sfx.impact (${surfaceSelect.value})`, context?.currentTime ?? 0);
    statusEl.textContent = `Triggered sfx.impact (${surfaceSelect.value})`;
  } else {
    profiler.emitEvent('error', 'POST_FAILED', res.error.code, context?.currentTime ?? 0);
    statusEl.textContent = `sfx.impact error: ${res.error.code}`;
  }
});

btnLayer.addEventListener('click', () => {
  if (!runtime) return;
  const res = runtime.postEvent('sfx.layer');
  if (res.ok) {
    activeHandles.add(res.value);
    profiler.emitEvent('event', 'POST_EVENT', 'sfx.layer', context?.currentTime ?? 0);
    statusEl.textContent = 'Triggered sfx.layer';
  }
});

btnDrone.addEventListener('click', () => {
  if (!runtime || !emitterBinding) return;
  if (droneHandle && !terminal(droneHandle)) {
    droneHandle.stop(80);
    activeHandles.delete(droneHandle);
    droneHandle = null;
    profiler.emitEvent('voice', 'STOP_DRONE', 'sfx.drone_3d', context?.currentTime ?? 0);
    statusEl.textContent = '3D drone stopped';
    return;
  }
  const res = runtime.postEvent('sfx.drone_3d', { emitterId: emitterBinding.id });
  if (res.ok) {
    droneHandle = res.value;
    activeHandles.add(res.value);
    profiler.emitEvent('voice', 'START_DRONE', `sfx.drone_3d (${modelSelect.value})`, context?.currentTime ?? 0);
    statusEl.textContent = `3D drone playing (${modelSelect.value})`;
  }
});

modelSelect.addEventListener('change', () => {
  if (!runtime) return;
  const wasPlaying = Boolean(droneHandle && !terminal(droneHandle));
  if (droneHandle) {
    droneHandle.stop(30);
    activeHandles.delete(droneHandle);
    droneHandle = null;
  }
  bindSpatialEmitter();
  if (wasPlaying && emitterBinding) {
    const res = runtime.postEvent('sfx.drone_3d', { emitterId: emitterBinding.id });
    if (res.ok) {
      droneHandle = res.value;
      activeHandles.add(res.value);
    }
  }
  statusEl.textContent = `Spatial model switched to ${modelSelect.value}`;
});

xRange.addEventListener('input', () => {
  orbitToggle.checked = false;
  emitterMesh.position.x = Number(xRange.value);
  xVal.textContent = `${emitterMesh.position.x.toFixed(1)} m`;
});

zRange.addEventListener('input', () => {
  orbitToggle.checked = false;
  emitterMesh.position.z = Number(zRange.value);
  zVal.textContent = `${emitterMesh.position.z.toFixed(1)} m`;
});

yawRange.addEventListener('input', () => {
  const deg = Number(yawRange.value);
  yawVal.textContent = `${deg}°`;
  listenerObj.rotation.y = (-deg * Math.PI) / 180;
});

surfaceSelect.addEventListener('change', () => {
  if (!runtime) return;
  if (emitterBinding) unwrap(runtime.setSwitch('Material', surfaceSelect.value, { emitterId: emitterBinding.id }));
  profiler.emitEvent('state', 'SET_SWITCH', `Material=${surfaceSelect.value}`, context?.currentTime ?? 0);
});

rtpcRange.addEventListener('input', () => {
  const v = Number(rtpcRange.value);
  rtpcVal.textContent = v.toFixed(2);
  if (!runtime) return;
  runtime.setRTPC('Intensity', v);
  runtime.setRTPC('FilterHz', 500 + v * 13500);
  profiler.emitEvent('rtpc', 'SET_RTPC', `Intensity=${v.toFixed(2)}`, context?.currentTime ?? 0);
});

volRange.addEventListener('input', () => {
  const db = Number(volRange.value);
  volVal.textContent = `${db} dB`;
  if (runtime) runtime.setUserVolume(db, 20);
});

let frameId = 0;
let lastTelemetry = 0;
function tick(now) {
  frameId = requestAnimationFrame(tick);
  if (orbitToggle.checked) {
    const angle = now * 0.0009;
    const x = Math.cos(angle) * 3.2;
    const z = Math.sin(angle) * 3.2;
    emitterMesh.position.set(x, 0.4, z);
    xRange.value = x.toFixed(1);
    zRange.value = z.toFixed(1);
    xVal.textContent = `${x.toFixed(1)} m`;
    zVal.textContent = `${z.toFixed(1)} m`;
  }
  emitterMesh.rotation.y = now * 0.0012;
  adapter?.update();
  renderer.render(scene, camera);

  if (runtime && now - lastTelemetry >= 250) {
    lastTelemetry = now;
    for (const h of [...activeHandles]) {
      if (terminal(h)) activeHandles.delete(h);
    }
    const snap = runtime.inspect();
    const loadedBanks = snap.banks.filter((b) => b.state === 'Ready').length;
    profiler.emitMetrics({
      physicalVoices: snap.engine.physicalVoices,
      logicalVoices: snap.engine.logicalVoices,
      steadyPcm: snap.resources.steadyPcm,
      peakManagedPcm: snap.resources.peakManagedPcm,
      loadedBanks,
      sampleRateHz: context?.sampleRate ?? 48000,
    });
    metricsEl.textContent = JSON.stringify(
      {
        voices: {
          physical: snap.engine.physicalVoices,
          logical: snap.engine.logicalVoices,
          filters: snap.filters,
        },
        pcmBytes: {
          steady: snap.resources.steadyPcm,
          peak: snap.resources.peakManagedPcm,
        },
        banksReady: loadedBanks,
        emitter: [
          Number(emitterMesh.position.x.toFixed(2)),
          Number(emitterMesh.position.y.toFixed(2)),
          Number(emitterMesh.position.z.toFixed(2)),
        ],
      },
      null,
      2,
    );
  }
}
frameId = requestAnimationFrame(tick);

window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frameId);
  ro.disconnect();
  profiler.dispose();
  void disposeAll();
  emitterGeo.dispose();
  emitterMat.dispose();
  grid.geometry.dispose();
  grid.material.dispose();
  renderer.dispose();
});
