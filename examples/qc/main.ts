import { createBufferRuntime } from '@audivren/runtime-web';
import type { BufferRuntime } from '@audivren/runtime-web';
import type { EventHandle, Result } from '@audivren/contracts';
interface Case { url: string; auditionSourceUrl: string; source: string; mime: string; levelDeltaDb: number | null; sourcePcm: { frames: number; sampleRateHz: number; channels: number }; targetBytes: number; codec: string; loopFrames: { startFrame: number; endFrame: number } | null }
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = element('status'), report = element('report'), select = element<HTMLSelectElement>('sample');
let cases: Case[] = []; let runtime: BufferRuntime | undefined; let generation = 0; let handle: EventHandle | undefined;
function controls(enabled: boolean) { for (const id of ['original', 'encoded', 'stop']) element<HTMLButtonElement>(id).disabled = !enabled; }
async function release() { generation++; const old = runtime; runtime = undefined; controls(false); if (old) { unwrap(await old.dispose()); report.textContent = JSON.stringify(old.inspect(), null, 2); } status.textContent = '已释放'; }
element('prepare').addEventListener('click', async () => {
  const c = cases[select.selectedIndex]; if (!c) return;
  const current = ++generation; const old = runtime; controls(false);
  const audio = createBufferRuntime({ baseUrl: './' }); runtime = audio; const unlocked = audio.unlock(); status.textContent = '准备中';
  try {
    if (old) unwrap(await old.dispose()); unwrap(await unlocked);
    unwrap(await audio.prepareBuffer({ id: 101, url: c.auditionSourceUrl, mime: 'audio/wav', maxBytes: 1024 * 1024 }));
    unwrap(await audio.prepareBuffer({ id: 102, url: c.url, mime: c.mime, maxBytes: 1024 * 1024 }));
    if (current !== generation) return;
    unwrap(audio.setUserVolume(-12, 0));
    for (let i = 0; i < 2; i++) unwrap(audio.defineEvent({ id: 301 + i, assetId: 101 + i, busId: 2, gainDb: i === 0 ? 0 : -(c.levelDeltaDb ?? 0), rate: 1, priority: 50, maxInstances: 2, cooldownMs: 0, ...(c.loopFrames ? { loop: { startSec: c.loopFrames.startFrame / c.sourcePcm.sampleRateHz, endSec: c.loopFrames.endFrame / c.sourcePcm.sampleRateHz } } : {}) }));
    controls(true); status.textContent = '已就绪：A/B 使用真实 Buffer 播放';
    report.textContent = JSON.stringify({ source: c.source, codec: c.codec, sourcePcm: c.sourcePcm, targetBytes: c.targetBytes, measuredLevelDeltaDb: c.levelDeltaDb, listening: 'PENDING' }, null, 2);
  } catch (error) { if (current === generation) { await release(); status.textContent = `失败：${error instanceof Error ? error.message : 'unknown'}`; } }
});
for (const [id, event] of [['original', 301], ['encoded', 302]] as const) element(id).addEventListener('click', () => {
  if (!runtime) return; handle?.stop(10); const result = runtime.postEvent(event); if (result.ok) handle = result.value; else status.textContent = result.error.code;
});
element('stop').addEventListener('click', () => { handle?.stop(30); });
element('release').addEventListener('click', () => { void release(); });
select.addEventListener('change', () => { void release(); });
addEventListener('pagehide', () => { void release(); });
void fetch('./manifest.json').then(async (r) => { if (!r.ok) throw new Error('清单加载失败'); cases = await r.json() as Case[]; cases.forEach((c, i) => { const option = document.createElement('option'); option.value = String(i); option.textContent = `${c.source.split('/').at(-1)} · ${c.codec}`; select.append(option); }); status.textContent = '点击准备样本'; }).catch((e: Error) => { status.textContent = e.message; });
