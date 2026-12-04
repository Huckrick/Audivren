import type { RuntimeBank, RuntimeManifest } from '@audivren/contracts';
export function m0Fixture(): { manifest: RuntimeManifest; banks: RuntimeBank[] } {
  const buildId = 'm0-unit-1';
  const assets: RuntimeManifest['assets'] = [101, 102, 103, 104].map((id) => ({ id, targetHash: (id === 104 ? 101 : id).toString(16).padStart(64, '0'), channels: 1, sampleRateHz: 48000, frames: 4800, loop: null, loadPolicy: id === 102 ? 'on-demand' : 'resident', playbackMode: 'buffer', variants: [{ url: `${id === 104 ? 101 : id}.wav`, mime: 'audio/wav', bytes: 100, codec: 'pcm' }] }));
  const banks: RuntimeBank[] = [
    { schemaVersion: 1, buildId, id: 401, assets: [101], events: [301], dependencies: [], budgetBytes: 1000000, unloadPolicy: 'stop' },
    { schemaVersion: 1, buildId, id: 402, assets: [101, 102, 104], events: [301, 302, 304], dependencies: [401], budgetBytes: 1000000, unloadPolicy: 'stop' },
    { schemaVersion: 1, buildId, id: 403, assets: [101, 103], events: [301, 303], dependencies: [401], budgetBytes: 1000000, unloadPolicy: 'stop' },
  ];
  const manifest: RuntimeManifest = {
    schemaVersion: 1, buildId, runtimeRange: '>=0.1.0 <0.2.0', requiredFeatures: ['buffer', 'events', 'bus'], idMapVersion: 1, mediaVariants: ['audio/wav'], assets,
    sounds: assets.map((a, i) => ({ id: 201 + i, type: 'single', assetId: a.id, gainDb: 0, pitchSemitones: 0 })),
    events: assets.map((_, i) => ({ id: 301 + i, uniqueName: `event.${i}`, actions: [{ op: 'play', soundId: 201 + i }], busId: 2, priority: 50, maxInstances: 32, cooldownMs: 0 })),
    params: [], buses: [{ id: 1, parentId: null, name: 'Master', gainDb: 0, mute: false }, ...[2, 3, 4].map((id) => ({ id, parentId: 1, name: `Bus${id}`, gainDb: 0, mute: false }))],
    banks: banks.map((b) => ({ id: b.id, buildId, url: `banks/${b.id}.json` })),
  };
  return { manifest, banks };
}
