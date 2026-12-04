import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildShowcase } from '../../scripts/build-showcase.mjs';
import { FetchAssetProvider, readRuntimeDocuments } from '@audivren/host-web';
import { createSpatialAudioRuntime } from '@audivren/runtime-web/standard-spatial';
import { FakeAudioContext } from '../support/fake-audio-context.js';
afterEach(() => vi.unstubAllGlobals());

it('opens the Rust-compiled Showcase on a 200-only host, loads and plays both switch branches without network on post', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'audivren-showcase-'));
  let runtime;
  try {
    await buildShowcase(dir);
    const requests = [];
    vi.stubGlobal('fetch', async (url) => {
      const path = new URL(url).pathname.slice(1);
      requests.push(path);
      return new Response(await readFile(join(dir, path)), { status: 200 });
    });
    const assets = new FetchAssetProvider('https://fixture.test/');
    const docs = await readRuntimeDocuments(assets, 'manifest.json');
    expect(docs.ok).toBe(true);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('window', globalThis);
    const context = new FakeAudioContext();
    // The transport and bytes are real; the simulated decoder returns the compiler's metadata.
    context.decodeAudioData = async (bytes) => {
      const data = Buffer.from(bytes);
      const channelCount = data.readUInt16LE(22),
        rate = data.readUInt32LE(24);
      let offset = 12;
      while (data.toString('ascii', offset, offset + 4) !== 'data')
        offset += 8 + data.readUInt32LE(offset + 4) + (data.readUInt32LE(offset + 4) % 2);
      return context.createBuffer(channelCount, data.readUInt32LE(offset + 4) / data.readUInt16LE(32), rate);
    };
    const created = createSpatialAudioRuntime({ ...docs.value, context, assets });
    expect(created.ok).toBe(true);
    runtime = created.value;
    expect((await runtime.unlock()).ok).toBe(true);
    expect((await runtime.loadBank('showcase')).ok).toBe(true);
    const emitter = runtime.createEmitter({ model: 'equalpower', refDistance: 1, maxDistance: 28, rolloff: 1 });
    expect(emitter.ok).toBe(true);
    const readCount = requests.length;
    for (const value of ['bright', 'wide']) {
      context.currentTime += 1;
      expect(runtime.setSwitch('Material', value, { emitterId: emitter.value }).ok).toBe(true);
      const posted = runtime.postEvent('sfx.impact', { emitterId: emitter.value });
      expect(posted.ok).toBe(true);
      expect(posted.value.stop(0).ok).toBe(true);
    }
    expect(requests.length).toBe(readCount);
  } finally {
    if (runtime) await runtime.dispose();
    await rm(dir, { recursive: true, force: true });
  }
}, 45000);
