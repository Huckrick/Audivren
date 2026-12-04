import { createBufferRuntime } from '@audivren/runtime-web';
import type { BufferRuntime } from '@audivren/runtime-web';
import type { EventHandle, Result } from '@audivren/contracts';

const element = <T extends HTMLElement>(id: string) => {
  const found = document.getElementById(id); if (!found) throw new Error(`Missing control ${id}`); return found as T;
};
let runtime: BufferRuntime | undefined;
let handles: EventHandle[] = [];
let generation = 0;
const status = element('status');
const metric = element('metrics');
const controls = ['tone', 'stereo', 'loop', 'stop', 'bus', 'user', 'release'];
const setControls = (disabled: boolean) => controls.forEach((id) => { (element(id) as HTMLButtonElement | HTMLInputElement).disabled = disabled; });
function unwrap<T>(result: Result<T>): T { if (!result.ok) throw new Error(result.error.code); return result.value; }
element<HTMLButtonElement>('enable').addEventListener('click', () => { void enable(); });
async function enable() {
  const button = element<HTMLButtonElement>('enable'); button.disabled = true;
  const current = ++generation;
  try {
    if (runtime) unwrap(await runtime.dispose());
    const audio = createBufferRuntime({ baseUrl: new URL('./', location.href).href }); runtime = audio;
    // Invoke resume before any network awaits in this real gesture.
    const unlocked = audio.unlock(); status.textContent = '正在解锁与加载测试音频…'; unwrap(await unlocked);
    unwrap(audio.setUserVolume(-12, 0));
    for (const [id, file] of [[101, 'tone'], [102, 'stereo'], [103, 'loop']] as const) {
      unwrap(await audio.prepareBuffer({ id, url: `audio/${file}.wav`, mime: 'audio/wav', maxBytes: 128000 }));
    }
    for (const [id, assetId, loop] of [[301, 101, false], [302, 102, false], [303, 103, true]] as const) {
      unwrap(audio.defineEvent({ id, assetId, busId: 2, gainDb: 0, rate: 1, priority: 50, maxInstances: 8, cooldownMs: 0, ...(loop ? { loop: { startSec: 0, endSec: 0.1 } } : {}) }));
    }
    if (current !== generation) return;
    setControls(false); status.textContent = '已就绪：可播放短音、循环并验证淡出释放';
  } catch (error) { setControls(true); status.textContent = `准备失败：${error instanceof Error ? error.message : 'unknown error'}`; }
  finally { if (current === generation) button.disabled = false; }
}
for (const [control, id] of [['tone', 301], ['stereo', 302], ['loop', 303]] as const) {
  element(control).addEventListener('click', () => {
    if (!runtime) return;
    const result = runtime.postEvent(id);
    if (result.ok) { handles.push(result.value); status.textContent = `已触发事件 ${id}`; }
    else status.textContent = `播放被拒绝：${result.error.code}`;
  });
}
element('stop').addEventListener('click', () => { for (const handle of handles) handle.stop(100); status.textContent = '已请求 100 ms 淡出'; });
for (const name of ['bus', 'user'] as const) {
  element<HTMLInputElement>(name).addEventListener('input', (event) => {
    const db = Number((event.target as HTMLInputElement).value);
    element(`${name}-value`).textContent = `${db} dB`;
    const result = name === 'bus' ? runtime?.setBusVolume(2, db, 20) : runtime?.setUserVolume(db, 20);
    if (result && !result.ok) status.textContent = `音量失败：${result.error.code}`;
  });
}
async function release() {
  ++generation; const current = runtime; runtime = undefined; handles = []; setControls(true);
  if (current) {
    const result = await current.dispose(); metric.textContent = JSON.stringify(current.inspect(), null, 2);
    status.textContent = result.ok ? '已停止并释放；自建 AudioContext 已关闭' : `释放失败：${result.error.code}`;
  }
  element<HTMLButtonElement>('enable').disabled = false;
}
element('release').addEventListener('click', () => { void release(); });
const timer = setInterval(() => {
  if (!runtime) return;
  handles = handles.filter((h) => !['Ended', 'Failed', 'Cancelled'].includes(h.state()));
  metric.textContent = JSON.stringify(runtime.inspect(), null, 2);
}, 100);
window.addEventListener('pagehide', () => { clearInterval(timer); void release(); }, { once: true });
