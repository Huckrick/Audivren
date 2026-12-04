import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const sourceRoot = resolve(process.argv[2] ?? '.');
const model = JSON.parse(await readFile('examples/showcase/project.json', 'utf8'));
const master = await readFile('tests/audio-golden/tone.wav');
// Bundle the chosen checkout, substituting only the project host and terminal Web Audio device.
const bundled = await build({
  stdin: {
    contents:
      'export { Audition } from ' +
      JSON.stringify(resolve(sourceRoot, 'apps/studio-ui/src/player.ts')) +
      '; export { FakeAudioContext } from ' +
      JSON.stringify(resolve('tests/support/fake-audio-context.ts')),
    resolveDir: sourceRoot,
  },
  tsconfig: resolve(sourceRoot, 'tsconfig.tests.json'),
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  plugins: [
    {
      name: 'audition-simulation',
      setup(b) {
        b.onResolve({ filter: /^\.\/host\.js$/ }, () => ({ path: 'host', namespace: 'bench' }));
        b.onResolve({ filter: /^vitest$/ }, () => ({ path: 'devices', namespace: 'bench' }));
        b.onLoad({ filter: /.*/, namespace: 'bench' }, ({ path }) => ({
          contents:
            path === 'host'
              ? 'export const assetURL = p => p; export const documents = () => {}; export class StudioAssets {}'
              : 'export const vi = { fn: (fn = () => {}) => fn }',
        }));
      },
    },
  ],
});
const { Audition, FakeAudioContext } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64')
);
let started;
globalThis.AudioContext = class extends FakeAudioContext {
  createBufferSource() {
    const source = super.createBufferSource();
    source.start = () => started(performance.now());
    return source;
  }
};
globalThis.window = globalThis;
let reads = 0;
globalThis.fetch = async () => {
  reads++;
  return new Response(master);
};
const cold = [],
  hot = [],
  edited = [];
for (let sample = 0; sample < 240; sample++) {
  const player = new Audition();
  const event = { ...model.events[0], actions: [{ op: 'play', soundId: model.sounds[0].uuid }] };
  for (const [label, revision] of [
    [cold, model],
    [hot, model],
    [edited, { ...model }],
  ]) {
    const firstVoice = new Promise((done) => {
      started = done;
    });
    const start = performance.now();
    await player.previewEvent(revision, event, {}, 0);
    const elapsed = ((await firstVoice) - start) * 1000;
    if (sample >= 40) label.push(elapsed);
  }
  await player.dispose();
}
if (reads !== 240) throw new Error('Unexpected number of source reads: ' + reads);
function distribution(samples) {
  const ordered = samples.sort((a, b) => a - b);
  return {
    samples: ordered.length,
    p50Us: Number(ordered[Math.floor(ordered.length / 2)].toFixed(2)),
    p95Us: Number(ordered[Math.ceil(ordered.length * 0.95) - 1].toFixed(2)),
  };
}
console.log(
  JSON.stringify(
    {
      scope:
        'Single source, in-memory WAV and simulated AudioContext. From previewEvent call to first source.start(). No hardware or codec time.',
      runtime: process.version,
      warmup: 40,
      sourceReads: reads,
      hotReads: 0,
      cold: distribution(cold),
      hot: distribution(hot),
      newRevisionHotPcm: distribution(edited),
    },
    null,
    2,
  ),
);
