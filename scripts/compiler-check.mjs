import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cargo, rustEnv, root } from './rust-env.mjs';
const directory = '.tools/compiler-project'; await mkdir(`${directory}/assets`, { recursive: true });
if (process.argv.includes('--fresh')) await rm(`${directory}/.audivren/cache`, { recursive: true, force: true });
const project = JSON.parse(await readFile('tests/fixtures/project.valid.json', 'utf8'));
const qc = JSON.parse(await readFile('reports/WP03/golden-qc.json', 'utf8'));
const records = qc.cases ?? qc.records;
if (!Array.isArray(records)) throw new Error('Golden media report missing');
const selected = records.filter((r) => r.source.includes('/kenney/')).slice(0, 3);
for (const [i, record] of selected.entries()) {
  const bytes = await readFile(record.source); const name = record.source.split('/').at(-1); const a = project.assets[i];
  await copyFile(record.source, `${directory}/assets/${name}`);
  Object.assign(a, { path: `assets/${name}`, sourceHash: createHash('sha256').update(bytes).digest('hex'), frames: record.sourcePcm.frames, channels: record.sourcePcm.channels, sampleRateHz: record.sourcePcm.sampleRateHz, loadPolicy: i === 0 ? 'resident' : 'on-demand', playbackMode: 'buffer', licenseRef: 'kenney-ui-cc0' });
}
const provenance = JSON.parse(await readFile('tests/audio-golden/kenney/SOURCES.json', 'utf8'));
project.licenses = [{ id: 'kenney-ui-cc0', name: 'Kenney UI SFX · CC0-1.0', rights: 'redistributable', source: provenance.sourcePage }];
await writeFile(`${directory}/project.json`, JSON.stringify(project, null, 2));
await writeFile(`${directory}/build-options.json`, JSON.stringify({ outputDir: '.audivren/builds', codec: 'opus', bitrateKbps: 256, maxFiles: 20000, maxFileBytes: 26214400 }));
function run() {
  const result = spawnSync(cargo, ['run', '--locked', '-q', '-p', 'audivren-compiler', '--', resolve(directory), 'project.json', 'build-options.json'], { env: { ...rustEnv, AUDIVREN_TOOLCHAIN_ROOT: root }, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (result.status !== 0) throw new Error((result.stderr || 'Compiler failed').replaceAll(root, '<repo>/'));
  return JSON.parse(result.stdout).value;
}
const first = run(), second = run();
if (first.buildId !== second.buildId || second.report.encodedAssets !== 0) throw new Error('Repeat build/cache not stable');
const final = resolve(directory, second.relativePath), manifest = JSON.parse(await readFile(resolve(final, 'manifest.json'), 'utf8'));
for (const a of manifest.assets) { const bytes = await readFile(resolve(final, a.variants[0].url)); if (createHash('sha256').update(bytes).digest('hex') !== a.targetHash) throw new Error('Published media hash mismatch'); }
const saved = JSON.parse(await readFile(`${directory}/project.json`, 'utf8'));
if (JSON.stringify(saved.registry) !== JSON.stringify(second.project.registry)) throw new Error('Registry not persisted');
await mkdir('reports/WP04', { recursive: true });
await writeFile(`reports/WP04/compiler${process.argv.includes('--fresh') ? '-fresh' : ''}.json`, JSON.stringify({ fixture: directory, source: 'Three original CC0 Kenney recordings', first: first.report, repeat: second.report, stableBuild: first.buildId === second.buildId, registryPersisted: true, humanListening: 'PENDING OWNER', cloudflare: 'DEFERRED_BY_OWNER' }, null, 2) + '\n');
console.log(JSON.stringify({ buildId: second.buildId, scope: second.report.scope, sourceAssets: selected.length, encodedFirstRun: first.report.encodedAssets, cacheHitsOnRepeat: second.report.cacheHits, files: second.report.fileCount }));
