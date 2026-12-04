import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { EventEngine, validateRuntimeProgram } = await import(
  pathToFileURL(resolve(process.argv[2] ?? 'dist/runtime-core.js'))
);
const backend = {
  clock: { nowSec: () => 0, state: () => 'running' },
  capabilities: { maxVoices: 32, features: [] },
  onEnded: () => () => {},
  dispose: async () => {},
};
const rows = [];
for (const count of [1, 16, 64, 10000]) {
  const actions = Array.from({ length: count }, (_, i) => ({
    op: 'setGain',
    target: 'instance',
    gainDb: -3,
    fadeMs: 0,
    ...(i ? { after: { index: i - 1, on: 'end' } } : {}),
  }));
  const event = { id: 2, uniqueName: 'bench', busId: 1, priority: 50, maxInstances: 1, cooldownMs: 0, actions };
  const manifest = {
    schemaVersion: 1,
    runtimeRange: '>=0.1.0 <0.2.0',
    buildId: 'bench',
    idMapVersion: 1,
    requiredFeatures: ['events', 'bus'],
    mediaVariants: [],
    assets: [],
    sounds: [],
    params: [],
    events: [event],
    buses: [{ id: 1, name: 'Master', parentId: null, gainDb: 0, mute: false }],
    banks: [],
  };
  const engine = new EventEngine(validateRuntimeProgram(manifest, []), backend, {}, {});
  const samples = [];
  let error;
  for (let i = 0; i < (count === 10000 ? 10 : 600); i++) {
    const start = performance.now();
    const r = engine.postEvent(2);
    if (!r.ok || r.value.state() !== 'Ended') {
      error = r.error?.code ?? 'DID_NOT_END';
      break;
    }
    if (i >= (count === 10000 ? 2 : 100)) samples.push((performance.now() - start) * 1000);
  }
  samples.sort((a, b) => a - b);
  const percent = (p) => Number(samples[Math.floor(samples.length * p)]?.toFixed(2));
  rows.push({
    actions: count,
    samples: samples.length,
    ...(error ? { error } : { p50Us: percent(0.5), p95Us: percent(0.95) }),
  });
  await engine.dispose();
}
console.log(
  JSON.stringify(
    {
      runtime: process.version,
      platform: process.platform,
      arch: process.arch,
      scope: 'control-only setGain chain, no physical voices',
      rows,
    },
    null,
    2,
  ),
);
