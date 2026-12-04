import { expect, it, vi } from 'vitest';
import { CancellationSource, ResourceManager } from '@audivren/runtime-core';
import type { AssetRegistry, ResourceLimits, ResourceSpec } from '@audivren/runtime-core';
import type { DecodedMeta, PreparationHandle, Result } from '@audivren/contracts';
import { MockBackend } from '../support/mock-backend.js';
import { MemoryAssetProvider } from '../support/memory-assets.js';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';
const meta: DecodedMeta = { sampleRateHz: 48000, frames: 4800, channels: 1, pcmBytes: 19200 };
const ok = (): Result<void> => ({ ok: true, value: undefined });
const spec = (id: number, hash = id): ResourceSpec => ({ id, targetHash: hash.toString(16).padStart(64, '0'), url: `${id}.wav`, mime: 'audio/wav', codec: 'pcm', bytes: 100, frames: 4800, channels: 1, sampleRateHz: 48000 });
const unwrap = <T>(r: Result<T>) => { if (!r.ok) throw new Error(r.error.code); return r.value; };
const token = () => new CancellationSource().token;
async function turns(count = 12) { for (let i = 0; i < count; i++) await Promise.resolve(); }
async function until(check: () => boolean) { for (let i = 0; i < 80; i++) { if (check()) return; await Promise.resolve(); } throw new Error('Fixture did not reach expected state'); }
function setup(overrides: Partial<ResourceLimits> = {}, verify?: (bytes: Uint8Array, hash: string) => Promise<boolean>) {
  const clock = new VirtualClock(), scheduler = new ManualScheduler(), backend = new MockBackend(clock, scheduler, false);
  const files = new Map<string, Uint8Array>(); for (let i = 101; i < 110; i++) files.set(`${i}.wav`, new Uint8Array(100));
  const provider = new MemoryAssetProvider(files);
  const registry: AssetRegistry = { registerAsset: vi.fn(() => ok()), unregisterAsset: vi.fn(() => ok()) };
  const manager = new ResourceManager(backend, provider, scheduler, { sampleRateHz: 48000, steadyPcmBytes: 1000000, peakPcmBytes: 1100000, encodedBytes: 1000000, idleCacheBytes: 100000, leaseTtlMs: 1000, ...overrides }, registry, verify);
  for (let id = 101; id < 110; id++) unwrap(manager.register(spec(id)));
  async function prepared(id = 101): Promise<PreparationHandle> { const p = manager.prepare(id, token()); await until(() => backend.pendingDecodes > 0); backend.completeDecode(id, { ok: true, value: meta }); return unwrap(await p); }
  return { manager, backend, registry, provider, files, scheduler, prepared };
}
it('shares one physical decode for hash aliases with independent cancelled waiters and preparation leases', async () => {
  const { manager, backend, provider } = setup(); unwrap(manager.register(spec(501, 101))); expect(manager.physicalId(501)).toBe(101);
  const a = new CancellationSource(), b = new CancellationSource();
  const pa = manager.prepare(101, a.token), pb = manager.prepare(501, b.token);
  await until(() => backend.pendingDecodes === 1); expect(manager.inspect()).toMatchObject({ reservedPcm: 19208, inflightEncoded: 100, copyBytes: 200, pendingCount: 2 });
  a.cancel(); expect(await pa).toMatchObject({ error: { code: 'CANCELLED' } }); expect(manager.inspect().reservedPcm).toBe(19208);
  backend.completeDecode(101); const lease = unwrap(await pb); expect(provider.reads).toBe(1); expect(manager.inspect()).toMatchObject({ steadyPcm: 19200, reservedPcm: 0, preparePins: 1 });
  const second = unwrap(await manager.prepare(101, token())); expect(second.id).not.toBe(lease.id); expect(manager.inspect().preparePins).toBe(2);
  lease.release(); lease.release(); second.release(); manager.trim(true); expect(backend.assets.size).toBe(0); unwrap(await manager.dispose());
});
it('accepts low positive IDs from the unified compiler registry while keeping zero reserved', async () => {
  const { manager } = setup(); expect(manager.register(spec(0))).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } }); unwrap(manager.register(spec(1))); expect(manager.physicalId(1)).toBe(1); unwrap(await manager.dispose());
});
it('retains reservations through uncancellable native decode; old cancellation cannot overwrite a retry generation', async () => {
  const { manager, backend } = setup({ idleCacheBytes: 0 }); const cancel = new CancellationSource();
  const pending = manager.prepare(101, cancel.token); await until(() => backend.pendingDecodes === 1); cancel.cancel();
  expect(await pending).toMatchObject({ error: { code: 'CANCELLED' } }); expect(manager.inspect().reservedPcm).toBe(19208);
  expect(await manager.prepare(101, token())).toMatchObject({ error: { code: 'CANCELLED' } });
  backend.completeDecode(101); await until(() => manager.inspect().pendingTasks === 0); expect(manager.inspect()).toMatchObject({ reservedPcm: 0, steadyPcm: 0 }); expect(backend.assets.size).toBe(0);
  const p = manager.prepare(101, token()); await until(() => backend.pendingDecodes === 1); backend.completeDecode(101); const lease = unwrap(await p); expect(lease.generation).toBe(2); lease.release(); unwrap(await manager.dispose());
});
it('checks budgets before read/decode and evicts only idle PCM; bank/voice/preparation pins protect data', async () => {
  const blocked = setup({ steadyPcmBytes: 19200, peakPcmBytes: 19200 });
  expect(await blocked.manager.prepare(101, token())).toMatchObject({ error: { code: 'BUDGET_EXCEEDED' } }); expect(blocked.provider.reads).toBe(0); unwrap(await blocked.manager.dispose());
  const { manager, backend, prepared } = setup({ steadyPcmBytes: 19200, peakPcmBytes: 19208, idleCacheBytes: 19200 });
  const lease = await prepared(); const bank = unwrap(manager.pinBank(101)); const voice = unwrap(manager.retainVoice(101)); lease.release();
  expect(await manager.prepare(102, token())).toMatchObject({ error: { code: 'BUDGET_EXCEEDED' } }); bank();
  expect(await manager.prepare(102, token())).toMatchObject({ error: { code: 'BUDGET_EXCEEDED' } }); expect(backend.assets.has(101)).toBe(true);
  voice(); const next = manager.prepare(102, token()); await until(() => backend.pendingDecodes === 1); expect(backend.assets.has(101)).toBe(false); backend.completeDecode(102); unwrap(await next).release();
  expect(manager.inspect().peakManagedPcm).toBeLessThanOrEqual(19208); unwrap(await manager.dispose());
});
it('expires preparation leases with control time, even while the audio clock is suspended', async () => {
  const { manager, scheduler, prepared, backend } = setup({ idleCacheBytes: 0, leaseTtlMs: 50 });
  const lease = await prepared(); scheduler.advance(49); expect(manager.inspect().preparePins).toBe(1);
  scheduler.advance(1); expect(manager.inspect()).toMatchObject({ preparePins: 0, steadyPcm: 0 }); expect(backend.assets.size).toBe(0); lease.release(); expect(scheduler.pendingCount).toBe(0); unwrap(await manager.dispose());
});
it('limits native decode concurrency and cancels a queued subscriber without leaking encoded or PCM reservations', async () => {
  const { manager, backend } = setup({ decodes: 2, downloads: 4, idleCacheBytes: 0 });
  const cancel = new CancellationSource(); const promises = [manager.prepare(101, token()), manager.prepare(102, token()), manager.prepare(103, cancel.token), manager.prepare(104, token())];
  await until(() => manager.inspect().decode.queued === 2); expect(backend.pendingDecodes).toBe(2); expect(manager.inspect().decode.active).toBe(2);
  cancel.cancel(); expect(await promises[2]).toMatchObject({ error: { code: 'CANCELLED' } });
  backend.completeDecode(101); backend.completeDecode(102); await until(() => backend.pendingDecodes === 1); backend.completeDecode(104);
  for (const i of [0, 1, 3]) unwrap(await promises[i]!).release(); await until(() => manager.inspect().pendingTasks === 0);
  expect(manager.inspect()).toMatchObject({ reservedPcm: 0, inflightEncoded: 0, copyBytes: 0, steadyPcm: 0, decode: { active: 0, queued: 0 } }); unwrap(await manager.dispose());
});
it('reports wrong decoded metadata/overshoot and releases the native buffer, including registry exceptions', async () => {
  const a = setup(); const p = a.manager.prepare(101, token()); await until(() => a.backend.pendingDecodes === 1);
  a.backend.completeDecode(101, { ok: true, value: { ...meta, frames: 9600, pcmBytes: 38400 } });
  expect(await p).toMatchObject({ error: { code: 'DECODE_FAILED' } }); expect(a.backend.assets.size).toBe(0); expect(a.manager.inspect()).toMatchObject({ reservedPcm: 0, observedDecodeOvershootBytes: 19192, peakManagedPcm: 38400 }); unwrap(await a.manager.dispose());
  const b = setup(); vi.mocked(b.registry.registerAsset).mockImplementation(() => { throw new Error('Host registry failure'); });
  const bad = b.manager.prepare(101, token()); await until(() => b.backend.pendingDecodes === 1); b.backend.completeDecode(101);
  expect(await bad).toMatchObject({ error: { code: 'BACKEND_FAILED' } }); expect(b.backend.assets.size).toBe(0); unwrap(await b.manager.dispose());
});
it('cleans 404/hash/decode failures and waits for the true native completion on disposal', async () => {
  const a = setup(); a.files.delete('101.wav'); expect(await a.manager.prepare(101, token())).toMatchObject({ error: { code: 'LOAD_FAILED' } }); expect(a.manager.inspect().reservedPcm).toBe(0); unwrap(await a.manager.dispose());
  const b = setup({}, async () => false); expect(await b.manager.prepare(101, token())).toMatchObject({ error: { code: 'LOAD_FAILED' } }); expect(b.backend.pendingDecodes).toBe(0); unwrap(await b.manager.dispose());
  const c = setup(); const failure = c.manager.prepare(101, token()); await until(() => c.backend.pendingDecodes === 1); c.backend.completeDecode(101, { ok: false, error: { code: 'DECODE_FAILED' } }); expect(await failure).toMatchObject({ error: { code: 'DECODE_FAILED' } });
  const pending = c.manager.prepare(102, token()); await until(() => c.backend.pendingDecodes === 1);
  let disposed = false; const disposal = c.manager.dispose().then((r) => { disposed = true; return r; });
  expect(await pending).toMatchObject({ error: { code: 'DISPOSED' } }); await turns(); expect(disposed).toBe(false); expect(c.manager.inspect().reservedPcm).toBe(19208);
  c.backend.completeDecode(102); unwrap(await disposal); expect(c.manager.inspect()).toMatchObject({ assets: 0, steadyPcm: 0, reservedPcm: 0, pendingTasks: 0 }); expect(c.backend.assets.size).toBe(0);
});
