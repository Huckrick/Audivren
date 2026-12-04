import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createAudioRuntime } from '@audivren/runtime-web/standard';
import { Audition } from '../../apps/studio-ui/src/player.js';
import { FakeAudioContext } from '../support/fake-audio-context.js';

vi.mock('../../apps/studio-ui/src/host.js', () => ({
  assetURL: (path) => path,
  documents: vi.fn(),
  StudioAssets: class {},
}));
afterEach(() => vi.unstubAllGlobals());

it('compares first and repeat posts from 64 distinct source masters against an in-memory Standard Bank', async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('window', globalThis);
  const p = JSON.parse(readFileSync('examples/showcase/project.json'));
  const master = readFileSync('tests/audio-golden/tone.wav');
  const blobs = new Map(),
    runtimeSounds = [],
    runtimeAssets = [];
  p.assets = [];
  p.sounds = [];
  const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  for (let i = 0; i < 64; i++) {
    const bytes = Buffer.from(master);
    bytes.writeInt16LE(i, bytes.length - 2);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const url = 'source/' + uuid(100 + i);
    blobs.set(url, bytes);
    const asset = {
      uuid: uuid(100 + i),
      path: url,
      sourceHash: hash,
      channels: 1,
      sampleRateHz: 48000,
      frames: 4800,
      loop: null,
      loadPolicy: 'on-demand',
      playbackMode: 'buffer',
      qualityClass: 'ordinary-sfx',
      licenseRef: 'golden',
      trimDb: 0,
    };
    p.assets.push(asset);
    p.sounds.push({ uuid: uuid(200 + i), type: 'single', assetId: asset.uuid, gainDb: 0, pitchSemitones: 0 });
    runtimeAssets.push({
      ...asset,
      id: 100 + i,
      targetHash: hash,
      variants: [{ url, bytes: bytes.length, mime: 'audio/wav', codec: 'pcm' }],
    });
    runtimeSounds.push({ id: 200 + i, type: 'single', assetId: 100 + i, gainDb: 0, pitchSemitones: 0 });
  }
  const sequence = {
    uuid: uuid(500),
    type: 'sequence',
    children: p.sounds.map((s) => s.uuid),
    gainDb: 0,
    pitchSemitones: 0,
  };
  p.sounds.push(sequence);
  const counts = { studio: 0, standard: 0 };
  vi.stubGlobal('fetch', async (url) => {
    counts.studio++;
    return new Response(blobs.get(url));
  });
  const studio = new Audition();
  const event = { ...p.events[0], actions: [{ op: 'play', soundId: sequence.uuid }] };
  const m = {
    schemaVersion: 1,
    buildId: 'preview-comparison',
    runtimeRange: '>=0.1.0 <0.2.0',
    idMapVersion: 1,
    requiredFeatures: ['buffer', 'events', 'bus', 'sequence'],
    mediaVariants: ['audio/wav'],
    assets: runtimeAssets,
    sounds: [...runtimeSounds, { ...sequence, id: 500, children: runtimeSounds.map((s) => s.id) }],
    params: [],
    buses: [{ id: 1, name: 'Master', gainDb: 0, mute: false, parentId: null }],
    events: [{ ...event, id: 2, busId: 1, cooldownMs: 0, actions: [{ op: 'play', soundId: 500 }] }],
    banks: [{ id: 3, url: 'banks/3.json', buildId: 'preview-comparison' }],
  };
  const context = new FakeAudioContext();
  const created = createAudioRuntime({
    manifest: m,
    context,
    banks: [
      {
        schemaVersion: 1,
        id: 3,
        buildId: m.buildId,
        events: [2],
        assets: runtimeAssets.map((a) => a.id),
        dependencies: [],
        budgetBytes: 4000000,
        unloadPolicy: 'stop',
      },
    ],
    assets: {
      read: async (path) => {
        counts.standard++;
        return Uint8Array.from(blobs.get(path));
      },
    },
  });
  expect(created.ok).toBe(true);
  const audio = created.value;
  try {
    await studio.previewEvent(p, event, {}, 0);
    expect(counts.studio).toBe(1);
    await audio.unlock();
    expect((await audio.loadBank(3)).ok).toBe(true);
    const lease = await audio.prepareEvent(2);
    expect(lease.ok).toBe(true);
    expect(audio.postEvent(2).ok).toBe(true);
    expect(counts.standard).toBe(64);
    expect(audio.inspect().resources.steadyPcm).toBe(64 * 4800 * 4);
    lease.value.release();
    // The second sequence post selects the next master without loading unrelated children.
    await studio.previewEvent(p, event, {}, 0);
    expect(counts.studio).toBe(2);
    console.log(
      '64-child sequence: cold source preview 1 decode (19,200 B), whole-event prepare 64 (1,228,800 B simulation).',
    );
  } finally {
    await studio.dispose();
    await audio.dispose();
  }
});
