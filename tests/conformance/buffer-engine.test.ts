import { expect, it, vi } from 'vitest';
import { BufferEngine } from '@audivren/runtime-core';
import type { BufferEvent } from '@audivren/contracts';
import { MockBackend } from '../support/mock-backend.js';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';

const event: BufferEvent = { id: 301, assetId: 101, busId: 1, gainDb: -3, rate: 1, priority: 50, maxInstances: 2, cooldownMs: 0 };
async function setup() {
  const clock = new VirtualClock(); const scheduler = new ManualScheduler(); const backend = new MockBackend(clock, scheduler);
  const engine = new BufferEngine(backend, scheduler); backend.createBus(1, null); engine.registerBus(1);
  await backend.unlock(); const loading = backend.decode(101, new Uint8Array([0]), 'mock'); scheduler.advance(); const decoded = await loading;
  if (!decoded.ok) throw new Error('decode fixture'); engine.registerAsset(101, decoded.value); engine.defineEvent(event);
  return { clock, scheduler, backend, engine };
}
it('dispatches a real backend command at injected audio time without reading or decoding on post', async () => {
  const { clock, backend, engine } = await setup(); clock.advance(125);
  const before = backend.commands.length; const result = engine.postEvent(301); expect(result.ok).toBe(true);
  expect(backend.commands.slice(before)).toEqual([{ op: 'start', args: [1, { assetId: 101, busId: 1, atSec: 0.125, offsetSec: 0, gainDb: -3, rate: 1 }] }]);
});
it('enforces preparation, cooldown, per-event and physical voice limits before allocating', async () => {
  const { engine, backend, clock } = await setup();
  expect(engine.postEvent(999)).toMatchObject({ error: { code: 'UNKNOWN_ID' } });
  engine.defineEvent({ ...event, id: 302, assetId: 102 }); expect(engine.postEvent(302)).toMatchObject({ error: { code: 'ASSET_NOT_READY' } });
  engine.defineEvent({ ...event, cooldownMs: 100 }); expect(engine.postEvent(301).ok).toBe(true);
  expect(engine.postEvent(301)).toMatchObject({ error: { code: 'VOICE_LIMIT' } }); clock.advance(101);
  expect(engine.postEvent(301).ok).toBe(true); clock.advance(101);
  const before = backend.commands.length; expect(engine.postEvent(301).ok).toBe(false); expect(backend.commands.length).toBe(before);
});
it('keeps a stopping instance alive until actual ended and ignores duplicate callbacks', async () => {
  const { scheduler, backend, engine } = await setup(); const posted = engine.postEvent(301); if (!posted.ok) throw new Error('post');
  posted.value.stop(100); posted.value.stop(0); expect(posted.value.state()).toBe('Stopping'); expect(engine.inspect().instances).toBe(1);
  backend.emitRawEnded(1); backend.emitRawEnded(1); expect(posted.value.state()).toBe('Stopping');
  scheduler.advance(); expect(posted.value.state()).toBe('Ended'); expect(engine.inspect().instances).toBe(0);
  expect(posted.value.stop().ok).toBe(true); backend.emitRawEnded(1); scheduler.advance(); expect(posted.value.state()).toBe('Ended');
});
it('retains physical tracking after a stop failure and does not revive a terminal Failed handle', async () => {
  const { engine, backend, scheduler } = await setup(); const posted = engine.postEvent(301); if (!posted.ok) throw new Error('post');
  vi.spyOn(backend, 'stop').mockImplementationOnce(() => { throw new Error('host stop failure'); });
  expect(posted.value.stop()).toMatchObject({ error: { code: 'BACKEND_FAILED' } }); expect(posted.value.state()).toBe('Failed'); expect(engine.inspect().instances).toBe(1);
  backend.emitRawEnded(1); scheduler.advance(); expect(posted.value.state()).toBe('Failed'); expect(engine.inspect().instances).toBe(0);
});
it('validates numeric/loop/ID namespace boundaries and refuses replacement of active definitions', async () => {
  const { engine } = await setup();
  for (const patch of [{ id: 1 }, { id: 101 }, { rate: NaN }, { rate: 0 }, { gainDb: Infinity }, { maxInstances: 0 }, { cooldownMs: -1 }, { loop: { startSec: 0, endSec: Infinity } }]) expect(engine.defineEvent({ ...event, ...patch }).ok).toBe(false);
  engine.defineEvent({ ...event, loop: { startSec: 0, endSec: 1 } }); expect(engine.postEvent(301)).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } });
  engine.defineEvent(event); engine.postEvent(301); expect(engine.defineEvent(event).ok).toBe(false); expect(engine.unregisterAsset(101).ok).toBe(false);
});
it('makes all handles terminal and cleans logical state on idempotent disposal', async () => {
  const { engine, scheduler, backend } = await setup(); const posted = engine.postEvent(301); if (!posted.ok) throw new Error('post');
  const a = engine.dispose(); expect(engine.dispose()).toBe(a); expect((await a).ok).toBe(true); scheduler.advance();
  expect(posted.value.state()).toBe('Cancelled'); expect(engine.inspect()).toEqual({ instances: 0, assets: 0, pendingNotifications: 0 });
  expect(backend.listenerCount).toBe(0); expect(engine.postEvent(301)).toMatchObject({ error: { code: 'DISPOSED' } });
});
