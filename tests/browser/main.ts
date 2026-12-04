import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { CancellationSource, CoreSession } from '@audivren/runtime-core';
import { MockBackend } from '../support/mock-backend.js';
import { ManualScheduler, VirtualClock } from '../support/virtual-time.js';
import { MemoryAssetProvider } from '../support/memory-assets.js';

const button = document.querySelector<HTMLButtonElement>('#run');
const status = document.querySelector<HTMLOutputElement>('#status');
if (!button || !status) throw new Error('Harness elements missing');
button.addEventListener('click', () => { void run(); });
async function run() {
  if (!button || !status) return;
  button.disabled = true; status.textContent = 'RUNNING';
  try {
    const responses = await Promise.all([fetch('./fixtures/schema.json'), fetch('./fixtures/manifest.json')]);
    if (responses.some((r) => !r.ok)) throw new Error('Fixture HTTP failure');
    const schema: object = await responses[0]!.json(); const manifest: unknown = await responses[1]!.json();
    const ajv = new Ajv({ strict: true }); addFormats(ajv);
    const valid = ajv.compile({ ...schema, $ref: '#/definitions/RuntimeManifest' });
    if (!valid(manifest)) throw new Error('Schema validation failed');
    const scheduler = new ManualScheduler(); const backend = new MockBackend(new VirtualClock(), scheduler);
    const core = new CoreSession({ backend, scheduler, assets: new MemoryAssetProvider(), ownsBackend: true });
    let ended = 0;
    core.observeVoice(1, () => { ended++; }); backend.emitRawEnded(1); backend.emitRawEnded(1);
    if (ended !== 0) throw new Error('Synchronous reentry');
    scheduler.advance(); if (Number(ended) !== 1) throw new Error('Completion not deduplicated');
    const cancel = new CancellationSource(); cancel.cancel();
    if (!cancel.token.cancelled) throw new Error('Cancellation failed');
    await core.dispose(); backend.emitRawEnded(1); scheduler.advance();
    if (Number(ended) !== 1 || backend.listenerCount !== 0) throw new Error('Late callback after disposal');
    status.textContent = 'PASS — Schema、模块加载、取消、回调隔离与释放';
  } catch (error) { status.textContent = `FAIL — ${error instanceof Error ? error.message : 'Unknown failure'}`; }
  finally { button.disabled = false; }
}
