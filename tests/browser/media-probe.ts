import { createBufferRuntime } from '@audivren/runtime-web';
import type { Result } from '@audivren/contracts';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
interface MediaCase { url: string; mime: string; sourcePcm: { frames: number; sampleRateHz: number; channels: number }; codec: string }
async function codecs() {
  const cases: MediaCase[] = await (await fetch('/media/manifest.json')).json();
  const context = new OfflineAudioContext(2, 4800, 48000);
  const audio = createBufferRuntime({ context, baseUrl: new URL('/media/', location.href).href });
  const results = [];
  for (const [i, c] of cases.entries()) {
    const result = await audio.prepareBuffer({ id: 101 + i, url: c.url, mime: c.mime, maxBytes: 1024 * 1024 });
    results.push({ source: c.url, result, expectedFrames: Math.round(c.sourcePcm.frames * 48000 / c.sourcePcm.sampleRateHz), expectedChannels: c.sourcePcm.channels });
  }
  unwrap(await audio.dispose()); return { results, disposed: audio.inspect() };
}
async function loops() {
  const start = 480, end = 4320, span = end - start, cycles = 100;
  const length = end + span * cycles;
  const context = new OfflineAudioContext(1, length, 48000);
  const reference = await context.decodeAudioData(await (await fetch('/m0/audio/loop.wav')).arrayBuffer());
  const expected = reference.getChannelData(0);
  const audio = createBufferRuntime({ context, baseUrl: new URL('/m0/', location.href).href });
  unwrap(await audio.prepareBuffer({ id: 101, url: 'audio/loop.wav', mime: 'audio/wav', maxBytes: 16000 }));
  unwrap(audio.defineEvent({ id: 301, assetId: 101, busId: 2, gainDb: 0, rate: 1, priority: 50, maxInstances: 1, cooldownMs: 0, loop: { startSec: start / 48000, endSec: end / 48000 } }));
  unwrap(audio.postEvent(301)); const rendered = (await context.startRendering()).getChannelData(0);
  let maxError = 0; let worstFrame = 0;
  for (let i = 0; i < rendered.length; i++) {
    const offset = i < end ? i : start + (i - end) % span;
    const error = Math.abs(rendered[i]! - expected[offset]!); if (error > maxError) { maxError = error; worstFrame = i; }
  }
  unwrap(await audio.dispose()); return { cycles, sourceRate: 48000, start, end, renderedFrames: rendered.length, maxError, worstFrame, disposed: audio.inspect() };
}
const probe = { codecs, loops };
declare global { interface Window { mediaProbe: typeof probe } }
window.mediaProbe = probe;
