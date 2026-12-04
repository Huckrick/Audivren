import { expect, it } from 'vitest';
import { MockBackend } from '../support/mock-backend.js';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';
import type { PlaySpec } from '@audivren/contracts';

const spec: PlaySpec = { assetId: 1, busId: 2, atSec: 0, offsetSec: 0, gainDb: 0, rate: 1 };
function setup(autoDecode = false) { const clock = new VirtualClock(); const scheduler = new ManualScheduler(); return { clock, scheduler, backend: new MockBackend(clock, scheduler, autoDecode) }; }
it('retains an in-flight decode until completion after logical cancellation; cannot overwrite new generation', async () => {
  const { backend } = setup();
  const old = backend.decode(1, new Uint8Array(), 'mock'); backend.releaseAsset(1);
  expect(backend.pendingDecodes).toBe(1);
  expect(await backend.decode(1, new Uint8Array(), 'mock')).toMatchObject({ ok: false });
  backend.completeDecode(1); expect(await old).toEqual({ ok: false, error: { code: 'CANCELLED' } }); expect(backend.assets.size).toBe(0);
  const current = backend.decode(1, new Uint8Array(), 'mock'); backend.completeDecode(1);
  expect((await current).ok).toBe(true); expect(backend.assets.size).toBe(1);
});
it('records explicit decode failure and suppresses late completion after disposal', async () => {
  const { backend } = setup(); const failed = backend.decode(1, new Uint8Array(), 'bad');
  backend.completeDecode(1, { ok: false, error: { code: 'DECODE_FAILED' } });
  expect(await failed).toEqual({ ok: false, error: { code: 'DECODE_FAILED' } });
  const pending = backend.decode(2, new Uint8Array(), 'mock'); await backend.dispose();
  backend.completeDecode(2); expect(await pending).toEqual({ ok: false, error: { code: 'DISPOSED' } });
  expect(backend.pendingDecodes).toBe(0); expect(backend.assets.size).toBe(0);
});
it('requires unlock/preparation, completes a stopped voice once after audio-time fade, and forbids reuse', async () => {
  const { clock, scheduler, backend } = setup(true); const ended: number[] = [];
  backend.onEnded((id) => ended.push(id)); expect(backend.start(3, spec)).toMatchObject({ error: { code: 'AUDIO_LOCKED' } });
  await backend.unlock(); expect(backend.start(3, spec)).toMatchObject({ error: { code: 'ASSET_NOT_READY' } });
  const loading = backend.decode(1, new Uint8Array(), 'mock'); scheduler.advance(); await loading;
  expect(backend.createBus(2, null).ok).toBe(true); expect(backend.start(3, spec).ok).toBe(true);
  expect(() => backend.releaseAsset(1)).toThrow('active');
  backend.stop(3, 0, 100); backend.stop(3, 0, 100);
  clock.suspend(); scheduler.advance(100); expect(ended).toEqual([]); expect(backend.voices.size).toBe(1);
  clock.resume(); clock.advance(100); scheduler.advance(100); expect(ended).toEqual([]);
  scheduler.advance(); expect(ended).toEqual([3]); backend.finish(3); scheduler.advance(); expect(ended).toEqual([3]);
  expect(backend.start(3, spec)).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } });
  backend.releaseAsset(1); await backend.dispose(); expect(backend.voices.size).toBe(0); expect(scheduler.pendingCount).toBe(0);
});
