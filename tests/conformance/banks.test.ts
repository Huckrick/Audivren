import { expect, it } from 'vitest';
import { BankManager, BufferEngine, CancellationSource, M0Banks, ResourceManager, validateM0Plan } from '@audivren/runtime-core';
import type { RuntimeBank, RuntimeManifest, Result } from '@audivren/contracts';
import { MockBackend } from '../support/mock-backend.js';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';
import { MemoryAssetProvider } from '../support/memory-assets.js';
import { m0Fixture } from '../support/m0-plan.js';
const unwrap = <T>(r: Result<T>) => { if (!r.ok) throw new Error(r.error.code); return r.value; };
async function turns(n = 15) { for (let i = 0; i < n; i++) await Promise.resolve(); }
function setup(group = false) {
  const fixture = m0Fixture();
  if (group) { fixture.manifest.assets[2]!.loadPolicy = 'on-demand'; fixture.banks[1]!.assets.push(103); }
  const plan = validateM0Plan(fixture.manifest, fixture.banks);
  const clock = new VirtualClock(), scheduler = new ManualScheduler(), backend = new MockBackend(clock, scheduler, false);
  const files = new Map([101, 102, 103].map((id) => [`${id}.wav`, new Uint8Array(100)])); const provider = new MemoryAssetProvider(files);
  const resources: ResourceManager = new ResourceManager(backend, provider, scheduler, { sampleRateHz: 48000, steadyPcmBytes: 1000000, peakPcmBytes: 1100000, encodedBytes: 100000, idleCacheBytes: 0, leaseTtlMs: 1000 }, { registerAsset: (id, meta) => engine.registerAsset(id, meta), unregisterAsset: (id) => engine.unregisterAsset(id) });
  const engine: BufferEngine = new BufferEngine(backend, scheduler, true, resources);
  for (const [id, parent] of [[1, null], [2, 1], [3, 1], [4, 1]] as const) { unwrap(backend.createBus(id, parent)); unwrap(engine.registerBus(id)); }
  for (const a of plan.assets) unwrap(resources.register(a));
  for (const e of plan.events) unwrap(engine.defineEvent({ ...e, assetId: resources.physicalId(e.assetId)! }));
  const banks = group ? new BankManager({ assets: plan.assets, resident: plan.resident, banks: plan.banks, events: plan.events.map((e) => ({ id: e.id, assets: e.id === 302 ? [102, 103] : [e.assetId] })) }, resources, engine, scheduler, 48000, 1000) : new M0Banks(plan, resources, engine, scheduler, 48000, 1000);
  async function drive<T>(promise: Promise<T>, decode = true): Promise<T> {
    let done = false; let result: T; let failure: unknown;
    void promise.then((r) => { done = true; result = r; }, (e) => { done = true; failure = e; });
    for (let i = 0; i < 250 && !done; i++) { if (decode) for (const id of [101, 102, 103]) backend.completeDecode(id); clock.advance(10); scheduler.advance(10); await turns(3); }
    if (!done) throw new Error(`Fixture timed out: ${JSON.stringify(banks.inspect())}`); if (failure) throw failure; return result!;
  }
  async function dispose() { banks.cancelAll(); resources.cancelAll(); unwrap(await engine.dispose()); unwrap(await drive(banks.dispose())); unwrap(await resources.dispose()); }
  return { fixture, plan, clock, scheduler, backend, provider, files, resources, engine, banks, drive, dispose };
}
it('merges concurrent loads, deduplicates hash aliases, and preserves common dependencies until their last parent unloads', async () => {
  const s = setup(); const a = s.banks.loadBank(402); expect(s.banks.loadBank(402)).toBe(a); const b = s.banks.loadBank(403);
  for (const r of await s.drive(Promise.all([a, b]))) unwrap(r);
  expect(s.provider.reads).toBe(2); expect(s.backend.assets.size).toBe(2); expect(s.resources.inspect().bankPins).toBe(4);
  unwrap(await s.drive(s.banks.unloadBank(402))); expect(s.resources.inspect().bankPins).toBe(3); expect(s.banks.inspect().find((b) => b.id === 401)?.parentReferences).toBe(1);
  unwrap(await s.drive(s.banks.unloadBank(403))); expect(s.resources.inspect()).toMatchObject({ steadyPcm: 0, bankPins: 0, activeVoices: 0 }); expect(s.backend.assets.size).toBe(0); await s.dispose();
});
it('prepares every possible child, retains early results during a slow sibling, then expires the complete group together', async () => {
  const s = setup(true); unwrap(await s.drive(s.banks.loadBank(402)));
  const prepared = s.banks.prepareEvent(302, new CancellationSource().token, 402); await turns(35); expect(s.backend.pendingDecodes).toBe(2);
  s.backend.completeDecode(102); await turns(15); expect(s.resources.inspect().preparePins).toBe(1);
  s.scheduler.advance(5000); await turns(15); expect(s.resources.inspect().preparePins).toBe(1); expect(s.resources.isReady(102)).toBe(true);
  s.backend.completeDecode(103); const lease = unwrap(await prepared); expect(s.resources.inspect().preparePins).toBe(2);
  s.scheduler.advance(999); expect(s.resources.inspect().preparePins).toBe(2); s.scheduler.advance(1); expect(s.resources.inspect().preparePins).toBe(0);
  expect(s.resources.isReady(102)).toBe(false); expect(s.resources.isReady(103)).toBe(false); lease.release(); await s.dispose();
});
it('a failed group releases its early leases and a late native sibling cannot restore preparation', async () => {
  const s = setup(true); unwrap(await s.drive(s.banks.loadBank(402))); s.files.delete('103.wav');
  const prepared = s.banks.prepareEvent(302, new CancellationSource().token, 402); await turns(35);
  expect(await prepared).toMatchObject({ error: { code: 'LOAD_FAILED' } }); expect(s.resources.inspect().preparePins).toBe(0);
  s.backend.completeDecode(102); await turns(15); expect(s.resources.isReady(102)).toBe(false); expect(s.resources.inspect().reservedPcm).toBe(0); await s.dispose();
});
it('post never loads on-demand data; explicit lease transfers to a voice until physical ended and unload stops only its owner', async () => {
  const s = setup(); unwrap(await s.backend.unlock()); unwrap(await s.drive(s.banks.loadBank(402))); unwrap(await s.drive(s.banks.loadBank(403)));
  const reads = s.provider.reads; expect(s.banks.postEvent(302, { bankId: 402 })).toMatchObject({ error: { code: 'ASSET_NOT_READY' } }); expect(s.provider.reads).toBe(reads);
  const lease = unwrap(await s.drive(s.banks.prepareEvent(302, new CancellationSource().token, 402)));
  const common = unwrap(s.banks.postEvent(301, { bankId: 401 })); const local = unwrap(s.banks.postEvent(302, { bankId: 402 })); lease.release();
  expect(s.resources.inspect()).toMatchObject({ preparePins: 0, activeVoices: 2 }); expect(s.backend.assets.has(102)).toBe(true);
  const unloading = s.banks.unloadBank(402); expect(s.banks.postEvent(302, { bankId: 402 })).toMatchObject({ error: { code: 'BANK_NOT_LOADED' } });
  unwrap(await s.drive(unloading)); expect(local.state()).toBe('Ended'); expect(common.state()).toBe('Playing'); expect(s.backend.assets.has(102)).toBe(false); expect(s.resources.inspect().activeVoices).toBe(1);
  unwrap(await s.drive(s.banks.unloadBank(403))); expect(common.state()).toBe('Ended'); expect(s.resources.inspect().steadyPcm).toBe(0); await s.dispose();
});
it('cancels one parent waiting for a shared dependency without cancelling the other parent or native decode', async () => {
  const s = setup(); const a = s.banks.loadBank(402), b = s.banks.loadBank(403); await turns(40); expect(s.backend.pendingDecodes).toBe(1);
  unwrap(await s.drive(s.banks.unloadBank(402), false)); expect(await a).toMatchObject({ error: { code: 'CANCELLED' } }); expect(s.backend.pendingDecodes).toBe(1); expect(s.resources.inspect().reservedPcm).toBeGreaterThan(0);
  unwrap(await s.drive(b)); expect(s.banks.inspect().find((b) => b.id === 403)?.state).toBe('Ready'); await s.dispose();
});
it('rolls back only failed-bank pins; an already ready scene continues to own and play shared data', async () => {
  const s = setup(); unwrap(await s.backend.unlock()); unwrap(await s.drive(s.banks.loadBank(402))); s.files.delete('103.wav');
  expect(await s.drive(s.banks.loadBank(403))).toMatchObject({ error: { code: 'LOAD_FAILED' } });
  expect(s.resources.inspect()).toMatchObject({ bankPins: 2, steadyPcm: 19200 }); expect(s.banks.postEvent(301, { bankId: 402 }).ok).toBe(true); await s.dispose();
});
it('late native completion does not restore an unloaded bank; preparation TTL cleans wrapper listeners and pins', async () => {
  const s = setup(); const loading = s.banks.loadBank(402); await turns(35); expect(s.backend.pendingDecodes).toBe(1);
  unwrap(await s.drive(s.banks.unloadBank(402), false)); expect(await loading).toMatchObject({ error: { code: 'CANCELLED' } }); expect(s.resources.inspect().reservedPcm).toBeGreaterThan(0);
  s.backend.completeDecode(101); await turns(20); expect(s.resources.inspect().steadyPcm).toBe(0); expect(s.banks.inspect().every((b) => b.state !== 'Ready')).toBe(true);
  unwrap(await s.drive(s.banks.loadBank(402))); const lease = unwrap(await s.drive(s.banks.prepareEvent(302, new CancellationSource().token, 402)));
  s.scheduler.advance(1000); expect(s.resources.inspect().preparePins).toBe(0); lease.release(); await s.dispose(); expect(s.scheduler.pendingCount).toBe(0);
});
it('rejects foreign builds, ID conflicts, invalid paths, cycles and unsupported semantics before creating audio nodes', () => {
  const cases: ((m: RuntimeManifest, b: RuntimeBank[]) => void)[] = [
    (m) => { m.buildId = '../bad'; }, (m) => { m.assets[0]!.id = 1; }, (m) => { m.assets[0]!.variants[0]!.url = '../private'; },
    (_, b) => { b[0]!.buildId = 'foreign'; }, (_, b) => { b[0]!.dependencies = [402]; }, (m) => { m.requiredFeatures.push('precision-streaming'); },
    (m) => { m.events[0]!.actions = [{ op: 'delay', ms: 2 }]; }, (m) => { m.assets[0]!.frames = 48000 * 600; },
  ];
  for (const mutate of cases) { const { manifest, banks } = m0Fixture(); mutate(manifest, banks); expect(() => validateM0Plan(manifest, banks)).toThrow(); }
});
it('loadBank called while the same bank is Unloading awaits unload completion and loads to Ready cleanly', async () => {
  const s = setup();
  unwrap(await s.backend.unlock());
  unwrap(await s.drive(s.banks.loadBank(402)));
  const lease = unwrap(await s.drive(s.banks.prepareEvent(302, new CancellationSource().token, 402)));
  unwrap(s.banks.postEvent(302, { bankId: 402 }));
  lease.release();
  const unloading = s.banks.unloadBank(402);
  expect(s.banks.inspect().find((b) => b.id === 402)?.state).toBe('Unloading');
  const reloading = s.banks.loadBank(402);
  unwrap(await s.drive(unloading));
  unwrap(await s.drive(reloading));
  expect(s.banks.inspect().find((b) => b.id === 402)?.state).toBe('Ready');
  await s.dispose();
});
