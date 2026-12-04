import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { FakeAudioContext } from '../support/fake-audio-context.js';
import { PreviewCache } from '../../apps/studio-ui/src/preview-cache.js';
import { PreviewSelection } from '../../apps/studio-ui/src/preview-selection.js';
import { FetchAssetProvider, readRuntimeDocuments } from '../../packages/host-web/src/index.js';
import { createGodotBridge } from '../../adapters/godot/web/bridge.js';
import { Audition } from '../../apps/studio-ui/src/player.js';
vi.mock('../../apps/studio-ui/src/host.js', () => ({
  assetURL: (path) => path,
  documents: vi.fn(),
  StudioAssets: class {},
}));
const project = () => JSON.parse(readFileSync('examples/showcase/project.json', 'utf8'));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('reads both runtime documents via the offline Electron scheme and keeps other origins out', async () => {
  vi.stubGlobal('location', { href: 'audivren://app/index.html' });
  const fetcher = vi.fn(
    async (url) =>
      new Response(
        JSON.stringify(String(url).endsWith('manifest.json') ? { banks: [{ url: 'banks/50.json' }] } : { id: 50 }),
        { status: 200 },
      ),
  );
  vi.stubGlobal('fetch', fetcher);
  const provider = new FetchAssetProvider('./');
  expect((await readRuntimeDocuments(provider, 'manifest.json')).ok).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(() => new FetchAssetProvider('audivren://other/')).toThrow();
  vi.stubGlobal('location', { href: 'https://example.test/' });
  expect(() => new FetchAssetProvider('audivren://app/')).toThrow();
});

it('resolves zero-weight no-repeat children the same way for Studio and exported sound data', () => {
  const p = project(),
    [a, b] = p.sounds;
  const container = {
    ...a,
    uuid: 'draft',
    type: 'random',
    children: [a.uuid, b.uuid],
    weights: [1, 0],
    noRepeat: true,
    randomGainDb: { min: 0, max: 0 },
    randomPitchSemitones: { min: 0, max: 0 },
  };
  p.sounds.push(container);
  const selection = new PreviewSelection(p);
  expect(
    Array.from({ length: 8 }, () => {
      const tx = selection.begin();
      const id = tx.resolve(container, {})[0].asset.uuid;
      tx.commit();
      return id;
    }),
  ).toEqual(Array(8).fill(a.assetId));
});

it('freezes a delayed Studio action across pause and cancels it on stop', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  const p = project();
  const event = {
    ...p.events[0],
    actions: [{ op: 'setRTPC', parameterId: p.params[0].uuid, value: 1, delayMs: 40 }],
  };
  const audition = new Audition(),
    change = vi.fn();
  await audition.previewEvent(p, event, {}, 0, { onSyncChange: change });
  audition.context.currentTime = 0.01;
  audition.pause();
  await vi.advanceTimersByTimeAsync(500);
  expect(change).not.toHaveBeenCalled();
  expect(audition.isDirectPaused).toBe(true);
  audition.resume();
  audition.context.currentTime = 0.04;
  await vi.advanceTimersByTimeAsync(31);
  expect(change).toHaveBeenCalledTimes(1);
  await audition.previewEvent(p, event, {}, 0, { onSyncChange: change });
  audition.stop();
  await vi.advanceTimersByTimeAsync(500);
  expect(change).toHaveBeenCalledTimes(1);
  await audition.dispose();
});

it('coalesces pending decodes, evicts by PCM bytes, and retries a rejected read', async () => {
  const cache = new PreviewCache(16);
  const decode = vi.fn(async () => ({ numberOfChannels: 1, length: 4 }));
  const a = cache.read('one', decode);
  expect(cache.read('one', decode)).toBe(a);
  await a;
  await cache.read('two', decode);
  await cache.read('one', decode);
  expect(decode).toHaveBeenCalledTimes(3);
  await expect(
    cache.read('bad', () => {
      throw new Error('bad');
    }),
  ).rejects.toThrow('bad');
  await cache.read('bad', decode);
  expect(decode).toHaveBeenCalledTimes(4);
});

it('returns Web bridge operation failures and the actual runtime handle', async () => {
  const stop = vi.fn(() => ({ ok: true })),
    close = vi.fn();
  const open = vi.fn(async () => ({
    audio: {
      loadBank: async (id) => (id === 'main' ? { ok: true } : { ok: false, error: { code: 'UNKNOWN_ID' } }),
      postEvent: (name) =>
        name === 'valid'
          ? { ok: true, value: { id: 72, state: () => 'Playing', stop } }
          : { ok: false, error: { code: 'UNKNOWN_ID' } },
    },
    close,
  }));
  const bridge = createGodotBridge(open);
  const run = async (op, args) => {
    const ticket = bridge.begin(op, JSON.stringify(args));
    await vi.waitFor(() => expect(ticket.done).toBe(true));
    return ticket.error;
  };
  const call = (op, args) => JSON.parse(bridge.invokeAudio(op, JSON.stringify(args)));
  expect(call('postEvent', ['valid']).ok).toBe(false);
  expect(await run('initialize', ['./audio/manifest.json'])).toBe('');
  expect(await run('loadBank', ['missing'])).toBe('UNKNOWN_ID');
  expect(await run('loadBank', ['main'])).toBe('');
  expect(call('postEvent', ['invalid']).ok).toBe(false);
  expect(call('postEvent', ['valid']).value).toBe(72);
  expect(call('stopInstance', [72, 30]).ok).toBe(true);
  expect(stop).toHaveBeenCalledWith(30);
  await run('dispose', []);
  expect(close).toHaveBeenCalledOnce();
});

it('propagates source Media rejection and releases the failed entry', async () => {
  const audition = new Audition();
  vi.stubGlobal(
    'Audio',
    class {
      play() {
        return Promise.reject(new Error('MEDIA_REJECTED'));
      }
    },
  );
  await expect(
    audition.previewRawSource('source', null, 0, { asset: { uuid: 'source', playbackMode: 'media' } }),
  ).rejects.toThrow('MEDIA_REJECTED');
  expect(audition.rawPreviewPlaying).toBe(false);
});

it('does not substitute another generation when two cold reads complete in reverse order', async () => {
  const audition = new Audition();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  const responses = new Map();
  vi.stubGlobal('fetch', (url) => new Promise((resolve) => responses.set(url, resolve)));
  const old = audition.previewRawSource('old');
  await vi.waitFor(() => expect(responses.has('source/old')).toBe(true));
  const current = audition.previewRawSource('new');
  await vi.waitFor(() => expect(responses.has('source/new')).toBe(true));
  responses.get('source/new')(new Response(new Uint8Array([1])));
  await current;
  responses.get('source/old')(new Response(new Uint8Array([0])));
  await old;
  expect(audition.context.bufferSourcesCreated).toBe(1);
  await audition.dispose();
});

it('reserves space before starting a decode and does not start an oversized source', async () => {
  const cache = new PreviewCache(16, 24);
  const release = [];
  const decode = vi.fn(() => new Promise((resolve) => release.push(() => resolve({ length: 4, numberOfChannels: 1 }))));
  const first = cache.read('first', decode, 16),
    second = cache.read('second', decode, 16);
  await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
  await expect(cache.read('large', decode, 25)).rejects.toThrow('BUDGET_EXCEEDED');
  release.shift()();
  await first;
  await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(2));
  release.shift()();
  await second;
});

it('closes a late Web session when the Godot scene exits during initialization', async () => {
  let opened;
  const close = vi.fn();
  const bridge = createGodotBridge(
    () =>
      new Promise((resolve) => {
        opened = resolve;
      }),
  );
  const init = bridge.begin('initialize', '["audio/manifest.json"]');
  await vi.waitFor(() => expect(opened).toBeDefined());
  bridge.begin('dispose', '[]');
  opened({ audio: {}, close });
  await vi.waitFor(() => expect(init.done).toBe(true));
  expect(init.error).toBe('CANCELLED');
  expect(close).toHaveBeenCalledOnce();
});

it('retries the same sequence child after a failed source decode', async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  const p = project(),
    first = p.sounds[0];
  const sequence = {
    uuid: 'seq',
    type: 'sequence',
    children: [first.uuid, p.sounds[1].uuid],
    gainDb: 0,
    pitchSemitones: 0,
  };
  p.sounds.push(sequence);
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', fetcher);
  const audition = new Audition();
  await expect(audition.previewSound(p, sequence, {}, 0)).rejects.toThrow('SOURCE_PREVIEW_FAILED');
  await audition.previewSound(p, sequence, {}, 0);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['source/' + first.assetId, 'source/' + first.assetId]);
  await audition.dispose();
});

it('finishes a deep draft control graph even when another draft container is empty', async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  const p = project();
  p.sounds.push({ uuid: 'draft-empty', type: 'layer', children: [], gainDb: 0, pitchSemitones: 0 });
  const values = [];
  const event = {
    ...p.events[0],
    actions: Array.from({ length: 10000 }, (_, i) => ({
      op: 'setRTPC',
      parameterId: p.params[0].uuid,
      value: i,
      ...(i ? { after: { index: i - 1, on: 'end' } } : {}),
    })),
  };
  const audition = new Audition();
  await audition.previewEvent(p, event, {}, 0, { onSyncChange: (_, value) => values.push(value) });
  expect(values).toHaveLength(10000);
  expect(values.at(-1)).toBe(9999);
  expect(audition.activeDirectEvent).toBe('');
  await audition.dispose();
});

it('drops obsolete queued decodes while a newer audition can claim the same pending asset', async () => {
  const cache = new PreviewCache(16, 16);
  const buffer = { length: 4, numberOfChannels: 1 };
  let release,
    oldWanted = true;
  const busy = cache.read(
    'active',
    () =>
      new Promise((done) => {
        release = done;
      }),
    16,
  );
  const load = vi.fn(async () => buffer);
  const skipped = cache.read('skipped', load, 16, () => oldWanted);
  const shared = cache.read('shared', load, 16, () => oldWanted);
  await vi.waitFor(() => expect(release).toBeDefined());
  oldWanted = false;
  const current = cache.read('shared', load, 16, () => true);
  expect(current).toBe(shared);
  const cancellation = expect(skipped).rejects.toThrow('CANCELLED');
  release(buffer);
  await Promise.all([busy, cancellation, current]);
  expect(load).toHaveBeenCalledOnce();
});
