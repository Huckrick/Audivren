import { describe, expect, it, vi } from 'vitest';
import { CancellationSource, CoreSession, runHostTask } from '@audivren/runtime-core';
import { MockBackend } from '../support/mock-backend.js';
import { MemoryAssetProvider } from '../support/memory-assets.js';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';

function setup(ownsBackend = true) {
  const clock = new VirtualClock(); const scheduler = new ManualScheduler();
  const backend = new MockBackend(clock, scheduler);
  const assets = new MemoryAssetProvider();
  const core = new CoreSession({ backend, scheduler, assets, ownsBackend });
  return { clock, scheduler, backend, assets, core };
}
describe('T01 WP00 portable lifecycle', () => {
  it('does not fetch/decode or start a voice while creating/observing a session', () => {
    const { core, assets, backend } = setup();
    expect(core.observeVoice(1, () => {})).toMatchObject({ ok: true });
    expect(assets.reads).toBe(0); expect(backend.commands).toEqual([]);
  });
  it('queues even a synchronous misbehaving backend and ignores duplicate/late completions', () => {
    const { core, scheduler, backend } = setup(); const ended = vi.fn();
    core.observeVoice(1, ended);
    backend.emitRawEnded(1); backend.emitRawEnded(1);
    expect(ended).not.toHaveBeenCalled();
    scheduler.advance(); expect(ended).toHaveBeenCalledTimes(1);
    backend.emitRawEnded(1); scheduler.advance(); expect(ended).toHaveBeenCalledTimes(1);
    expect(core.observeVoice(1, ended)).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
  });
  it('unsubscription cancels queued completion and does not allow handle reuse', () => {
    const { core, scheduler, backend } = setup(); const ended = vi.fn();
    const subscription = core.observeVoice(2, ended);
    backend.emitRawEnded(2);
    if (!subscription.ok) throw new Error('Expected subscription');
    subscription.value(); subscription.value(); scheduler.advance();
    expect(ended).not.toHaveBeenCalled();
    expect(core.observeVoice(2, ended).ok).toBe(false);
  });
  it.each([0, -1, 1.2, Number.NaN, Infinity, 0x1_0000_0000])('rejects invalid physical ID %s', (id) => {
    expect(setup().core.observeVoice(id, () => {}).ok).toBe(false);
  });
  it('disposes once, cancels pending notifications, unsubscribes and rejects new work', async () => {
    const { core, scheduler, backend } = setup(); const ended = vi.fn();
    core.observeVoice(3, ended); backend.emitRawEnded(3);
    const a = core.dispose(); const b = core.dispose(); expect(a).toBe(b);
    expect(await a).toEqual({ ok: true, value: undefined });
    scheduler.advance(); backend.emitRawEnded(3); scheduler.advance();
    expect(ended).not.toHaveBeenCalled(); expect(backend.disposeCount).toBe(1);
    expect(backend.listenerCount).toBe(0); expect(scheduler.pendingCount).toBe(0);
    expect(core.observeVoice(4, ended)).toEqual({ ok: false, error: { code: 'DISPOSED' } });
  });
  it('leaves an injected host-owned backend alive', async () => {
    const { core, backend } = setup(false); await core.dispose();
    expect(backend.disposeCount).toBe(0); expect(backend.listenerCount).toBe(0);
  });
  it('normalizes backend disposal failure and preserves idempotence', async () => {
    const { core, backend } = setup();
    const dispose = vi.spyOn(backend, 'dispose').mockRejectedValue(new Error('host failure'));
    const pending = core.dispose();
    expect(await pending).toEqual({ ok: false, error: { code: 'BACKEND_FAILED' } });
    expect(core.dispose()).toBe(pending); expect(dispose).toHaveBeenCalledTimes(1);
    expect(backend.listenerCount).toBe(0);
  });
  it('still disposes the owned backend if notification cleanup throws', async () => {
    class BrokenCleanupBackend extends MockBackend {
      override onEnded(callback: (id: number) => void): () => void {
        const off = super.onEnded(callback);
        return () => { off(); throw new Error('unsubscribe failure'); };
      }
    }
    const scheduler = new ManualScheduler(); const backend = new BrokenCleanupBackend(new VirtualClock(), scheduler);
    const core = new CoreSession({ backend, scheduler, assets: new MemoryAssetProvider(), ownsBackend: true });
    expect(await core.dispose()).toEqual({ ok: false, error: { code: 'BACKEND_FAILED' } });
    expect(backend.disposeCount).toBe(1); expect(backend.listenerCount).toBe(0);
  });
  it('normalizes synchronous throws and rejected promises from a host', async () => {
    expect(await runHostTask(() => { throw new Error('host fault'); })).toEqual({ ok: false, error: { code: 'BACKEND_FAILED' } });
    expect(await runHostTask(() => Promise.reject(new Error('host fault')))).toEqual({ ok: false, error: { code: 'BACKEND_FAILED' } });
    expect(await runHostTask(async () => ({ ok: false, error: { code: 'AUDIO_LOCKED' } }))).toEqual({ ok: false, error: { code: 'AUDIO_LOCKED' } });
  });
});
describe('VirtualClock and ManualScheduler', () => {
  it('keeps audio time frozen while suspended/closed despite control wakeups', () => {
    const clock = new VirtualClock(); const scheduler = new ManualScheduler(); const called = vi.fn();
    scheduler.wakeAfter(100, called); clock.advance(100); scheduler.advance(100);
    expect(called).toHaveBeenCalledTimes(1); expect(clock.nowSec()).toBe(0);
    clock.resume(); clock.advance(250); expect(clock.nowSec()).toBe(0.25);
    clock.suspend(); clock.advance(250); expect(clock.nowSec()).toBe(0.25);
    clock.close(); clock.resume(); clock.advance(100); expect(clock.state()).toBe('closed'); expect(clock.nowSec()).toBe(0.25);
  });
  it('orders same-time tasks, respects cancellation and defers nested callbacks', () => {
    const scheduler = new ManualScheduler(); const log: number[] = [];
    const cancel = scheduler.wakeAfter(0, () => log.push(99)); cancel(); cancel();
    scheduler.wakeAfter(0, () => { log.push(1); scheduler.wakeAfter(0, () => log.push(3)); });
    scheduler.wakeAfter(0, () => log.push(2)); expect(log).toEqual([]);
    scheduler.advance(); expect(log).toEqual([1, 2]); scheduler.advance(); expect(log).toEqual([1, 2, 3]);
  });
  it('rejects negative/nonfinite time', () => {
    const { clock, scheduler } = setup();
    for (const time of [-1, NaN, Infinity]) { expect(() => clock.advance(time)).toThrow(); expect(() => scheduler.advance(time)).toThrow(); expect(() => scheduler.wakeAfter(time, () => {})).toThrow(); }
  });
});
describe('Cancellation and bounded test assets', () => {
  it('notifies once, supports unsubscribe and immediately notifies late subscribers', () => {
    const source = new CancellationSource(); const log: number[] = [];
    const off = source.token.subscribe(() => log.push(99)); off(); off();
    source.token.subscribe(() => log.push(1)); source.cancel(); source.cancel();
    source.token.subscribe(() => log.push(2)); expect(log).toEqual([1, 2]); expect(source.token.cancelled).toBe(true);
  });
  it('still cancels every subscriber if one throws', () => {
    const source = new CancellationSource(); const called = vi.fn();
    source.token.subscribe(() => { throw new Error('subscriber fault'); }); source.token.subscribe(called);
    expect(() => source.cancel()).toThrow('subscriber fault'); expect(called).toHaveBeenCalledTimes(1); source.cancel();
  });
  it('bounds reads, returns independent bytes and distinguishes missing/cancelled', async () => {
    const data = new Uint8Array([1, 2]); const provider = new MemoryAssetProvider(new Map([['a', data]])); const source = new CancellationSource();
    const copy = await provider.read('a', 2, source.token); copy[0] = 9; expect(data[0]).toBe(1);
    await expect(provider.read('a', 1, source.token)).rejects.toEqual({ code: 'BUDGET_EXCEEDED' });
    await expect(provider.read('missing', 2, source.token)).rejects.toEqual({ code: 'LOAD_FAILED' });
    source.cancel(); await expect(provider.read('a', 2, source.token)).rejects.toEqual({ code: 'CANCELLED' });
  });
});
