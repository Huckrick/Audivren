import { Scene, PerspectiveCamera, WebGLRenderer, Mesh, SphereGeometry, MeshBasicMaterial, GridHelper } from 'three';
import { createSpatialRuntime } from '@audivren/runtime-web/spatial';
import { createThreeAdapter } from '@audivren/adapter-three';
const status = document.querySelector('#status'), metrics = document.querySelector('#metrics'), start = document.querySelector('#start');
const scene = new Scene(), camera = new PerspectiveCamera(50, 2, 0.1, 100);
camera.position.set(0, 3, 8); camera.lookAt(0, 0, 0);
const geometry = new SphereGeometry(0.35, 24, 16), material = new MeshBasicMaterial({ color: 0x8de2ca }), ball = new Mesh(geometry, material), grid = new GridHelper(20, 20);
scene.add(ball, grid); ball.position.x = -3;
const renderer = new WebGLRenderer({ antialias: true }); renderer.setSize(960, 480, false); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); document.querySelector('#scene').append(renderer.domElement);
let runtime, adapter, frame, generation = 0;
const unwrap = (r) => { if (!r.ok) throw new Error(r.error.code); return r.value; };
async function release() {
  generation++; adapter?.dispose(); adapter = undefined;
  if (runtime) { const old = runtime; runtime = undefined; unwrap(await old.dispose()); metrics.textContent = JSON.stringify(old.inspect(), null, 2); }
  status.textContent = '音频已释放'; start.disabled = false;
}
start.addEventListener('click', async () => {
  if (runtime) return; const current = ++generation; start.disabled = true;
  try {
    const audio = createSpatialRuntime({ baseUrl: '../' }); runtime = audio;
    const unlocked = audio.unlock(); status.textContent = '正在准备'; unwrap(await unlocked);
    unwrap(await audio.prepareBuffer({ id: 101, url: 'audio/loop.wav', mime: 'audio/wav', maxBytes: 16000 }));
    if (current !== generation) return;
    unwrap(audio.setUserVolume(-12, 0));
    unwrap(audio.defineEvent({ id: 301, assetId: 101, busId: 2, gainDb: 0, rate: 1, priority: 50, maxInstances: 1, cooldownMs: 0, loop: { startSec: 0, endSec: 0.1 } }));
    adapter = createThreeAdapter(audio); unwrap(adapter.bindListener(camera));
    const emitter = unwrap(adapter.bindEmitter(ball, { model: document.querySelector('#model').value, refDistance: 2, maxDistance: 50, rolloff: 1 }));
    unwrap(audio.postEvent(301, { emitterId: emitter.id })); status.textContent = '空间循环播放中';
  } catch (e) { await release(); status.textContent = `失败：${e.message}`; }
});
document.querySelector('#stop').addEventListener('click', () => { void release(); });
document.querySelector('#model').addEventListener('change', () => { void release(); });
document.querySelector('#x').addEventListener('input', (e) => { ball.position.x = Number(e.target.value); });
document.querySelector('#z').addEventListener('input', (e) => { ball.position.z = Number(e.target.value); });
document.querySelector('#turn').addEventListener('click', () => { camera.position.x *= -1; camera.position.z *= -1; camera.lookAt(0, 0, 0); });
let lastMetrics = 0;
function render(now) {
  frame = requestAnimationFrame(render);
  if (adapter) { const result = adapter.update(); if (!result.ok) status.textContent = `空间更新失败：${result.error.code}`; }
  renderer.render(scene, camera);
  if (runtime && now - lastMetrics > 100) { lastMetrics = now; metrics.textContent = JSON.stringify({ ...runtime.inspect(), adapter: adapter?.inspect(), renderer: { calls: renderer.info.render.calls, geometries: renderer.info.memory.geometries } }, null, 2); }
}
frame = requestAnimationFrame(render);
addEventListener('pagehide', () => { cancelAnimationFrame(frame); void release(); geometry.dispose(); material.dispose(); grid.geometry.dispose(); grid.material.dispose(); renderer.dispose(); });
