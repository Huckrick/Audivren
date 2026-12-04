import { expect, it } from 'vitest';
import { CancellationSource, MediaEventEngine, MediaResources, validateRuntimeProgram } from '@audivren/runtime-core';
import { ParameterStore } from '../../packages/runtime-core/src/parameters.js';
import type { AudioError, CancelToken, MediaBackend, MusicHandle, MusicState, Result } from '@audivren/contracts';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';
import { m0Fixture } from '../support/m0-plan.js';
const unwrap = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const ok = (): Result<void> => ({ ok: true, value: undefined });
async function turns() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
/** Control test double only; does not prove audio/codec/browser support. */
class MockMedia implements MediaBackend {
  capabilities = { direct: false, blob: false, ordinaryLoop: false, seek: false };
  prepareCount = 0; releaseCount = 0; disposeCount = 0; gain = 0;
  pending: { token: CancelToken; resolve(value: Result<MusicHandle>): void } | undefined;
  playing: ((value: Result<void>) => void) | undefined;
  listeners = new Set<(h: MusicHandle, state: MusicState, error?: AudioError) => void>();
  prepareMusic(_id: number, token: CancelToken): Promise<Result<MusicHandle>> { this.prepareCount++; return new Promise((resolve) => { this.pending = { token, resolve }; }); }
  ready() { this.pending?.resolve({ ok: true, value: { id: this.prepareCount, generation: this.prepareCount } }); this.pending = undefined; }
  playMusic(): Promise<Result<void>> { return new Promise((resolve) => { this.playing = resolve; }); }
  pauseMusic(): Result<void> { return ok(); }
  stopMusic(): Promise<Result<void>> { return Promise.resolve(ok()); }
  setMusicGain(_handle: MusicHandle, value: number): Result<void> { this.gain = value; return ok(); }
  releaseMusic(): void { this.releaseCount++; }
  onMusicState(callback: (h: MusicHandle, state: MusicState, error?: AudioError) => void): () => void { this.listeners.add(callback); return () => { this.listeners.delete(callback); }; }
  async dispose(): Promise<void> { this.disposeCount++; this.pending?.resolve({ ok: false, error: { code: 'DISPOSED' } }); this.pending = undefined; this.playing?.({ ok: false, error: { code: 'CANCELLED' } }); this.listeners.clear(); }
}
function setup() {
  const f = m0Fixture(); f.manifest.assets = [f.manifest.assets[0]!]; const asset = f.manifest.assets[0]!; asset.loadPolicy = 'media'; asset.playbackMode = 'media'; asset.frames = 14400000;
  f.manifest.sounds = [f.manifest.sounds[0]!]; f.manifest.events = [f.manifest.events[0]!]; f.banks = [f.banks[0]!]; f.manifest.banks = [f.manifest.banks[0]!]; f.manifest.requiredFeatures.push('media');
  const program = validateRuntimeProgram(f.manifest, f.banks, true), scheduler = new ManualScheduler(), clock = new VirtualClock(), backend = new MockMedia(); clock.resume();
  const resources = new MediaResources(backend, program.mediaSpecs, scheduler, 100), parameters = new ParameterStore(program.manifest.params); let nextId = 0;
  const engine = new MediaEventEngine(program, backend, resources, parameters, clock, scheduler, () => ++nextId, () => ok());
  async function drain() { for (let i = 0; i < 4; i++) { await turns(); scheduler.advance(0); } }
  async function prepared() { const pending = resources.prepare(101, new CancellationSource().token, true); await turns(); backend.ready(); return unwrap(await pending); }
  async function dispose() { resources.cancelAll(); unwrap(await engine.dispose()); unwrap(await resources.dispose()); expect(resources.inspect()).toMatchObject({ prepared: 0, activeReferences: 0, preparationPins: 0, pendingPreparations: 0 }); }
  return { program, resources, parameters, scheduler, clock, backend, engine, prepared, drain, dispose };
}
it('shares independent Media waiters; cancelling the final waiter never accepts its late native preparation', async () => {
  const s = setup(), one = new CancellationSource(), two = new CancellationSource();
  const a = s.resources.prepare(101, one.token), b = s.resources.prepare(101, two.token); await turns(); expect(s.backend.prepareCount).toBe(1); one.cancel(); expect(await a).toMatchObject({ error: { code: 'CANCELLED' } }); expect(s.backend.pending?.token.cancelled).toBe(false);
  s.backend.ready(); const held = unwrap(await b); expect(s.resources.inspect().preparationPins).toBe(1); held.release(); expect(s.backend.releaseCount).toBe(1);
  const cancelled = new CancellationSource(), old = s.resources.prepare(101, cancelled.token); await turns(); cancelled.cancel(); expect(await old).toMatchObject({ error: { code: 'CANCELLED' } }); s.backend.ready(); await s.drain(); expect(s.resources.ready(101)).toBeUndefined(); expect(s.backend.releaseCount).toBe(2); await s.dispose();
});
it('Media remains Preparing until the scheduled native completion and a paused request ignores a late play result', async () => {
  const s = setup(), lease = await s.prepared(); const handle = unwrap(s.engine.postEvent(301, { ownerId: 401 })); expect(handle.state()).toBe('Preparing'); expect(s.resources.inspect().activeReferences).toBe(1);
  unwrap(handle.pause()); expect(handle.state()).toBe('Paused'); s.backend.playing?.(ok()); await s.drain(); expect(handle.state()).toBe('Paused');
  unwrap(handle.resume()); expect(handle.state()).toBe('Preparing'); s.backend.playing?.(ok()); await turns(); expect(handle.state()).toBe('Preparing'); await s.drain(); expect(handle.state()).toBe('Playing');
  lease.release(); expect(s.resources.inspect()).toMatchObject({ preparationPins: 0, activeReferences: 1, prepared: 1 }); s.engine.stopOwner(401, 10); await s.drain(); expect(handle.state()).toBe('Ended'); expect(s.engine.ownerInstances(401)).toBe(0); expect(s.resources.inspect().activeReferences).toBe(0); await s.dispose();
});
it('autoplay rejection preserves a prepared lease for another real click; dispose settles pending play and removes subscriptions', async () => {
  const s = setup(), lease = await s.prepared(); const first = unwrap(s.engine.postEvent(301)); s.backend.playing?.({ ok: false, error: { code: 'AUDIO_LOCKED' } }); await s.drain(); expect(first.state()).toBe('Failed'); expect(first.error()?.code).toBe('AUDIO_LOCKED'); expect(s.resources.ready(101)).toBeDefined();
  const retry = unwrap(s.engine.postEvent(301)); expect(retry.id).not.toBe(first.id); const disposal = s.engine.dispose(); expect(s.engine.dispose()).toBe(disposal); unwrap(await disposal); expect(retry.state()).toBe('Ended'); lease.release(); unwrap(await s.resources.dispose()); expect(s.backend.listeners.size).toBe(0); expect(s.resources.inspect().activeReferences).toBe(0);
});
it('recovers refcounts cleanly when stopMusic() rejects during stop', async () => {
  const s = setup(), lease = await s.prepared();
  const handle = unwrap(s.engine.postEvent(301));
  s.backend.playing?.(ok());
  await s.drain();
  expect(handle.state()).toBe('Playing');
  s.backend.stopMusic = () => Promise.reject(new Error('Simulated media stop failure'));
  unwrap(handle.stop(20));
  await s.drain();
  expect(handle.state()).toBe('Failed');
  expect(s.resources.inspect().activeReferences).toBe(0);
  lease.release();
  await s.dispose();
});
