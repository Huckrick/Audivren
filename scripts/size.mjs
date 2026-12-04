import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { entries as entryDefinitions } from './entries.mjs';

const entries = [];
for (const [name] of entryDefinitions) {
  const raw = await readFile(`dist/${name}.js`);
  const min = await readFile(`dist/${name}.min.js`);
  const meta = JSON.parse(await readFile(`dist/${name}.min.meta.json`, 'utf8'));
  entries.push({ name, rawBytes: raw.length, minifiedBytes: min.length, gzipBytes: gzipSync(min, { level: 9, mtime: 0 }).length, brotliBytes: brotliCompressSync(min, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length, inputs: Object.keys(meta.inputs), imports: Object.values(meta.outputs).flatMap((o) => o.imports), outputs: Object.keys(meta.outputs) });
}
const js = (await readdir('dist', { recursive: true })).filter((f) => f.endsWith('.js'));
const expected = new Set(entries.flatMap((e) => [`${e.name}.js`, `${e.name}.min.js`]));
if (js.some((f) => !expected.has(f))) throw new Error('Unexpected/dynamic JavaScript chunk; update complete size inventory.');
const micro = entries.find((e) => e.name === 'runtime-web');
const spatial = entries.find((e) => e.name === 'spatial');
const adapter = entries.find((e) => e.name === 'adapter-three');
const managed = entries.find((e) => e.name === 'managed');
const music = entries.find((e) => e.name === 'music');
const stage = JSON.parse(await readFile('config/development-stage.json', 'utf8'));
const limits = JSON.parse(await readFile('config/runtime-budgets.json', 'utf8'));
const standard = entries.find((e) => e.name === 'standard');
const standardSpatial = entries.find((e) => e.name === 'standard-spatial');
const standardSpatialWithAdapter = standardSpatial.gzipBytes + adapter.gzipBytes;
const report = { phase: stage.workPackage, releaseGate: 'M0 Buffer/Spatial/managed/optional Music actual entries; human quality/physical devices/M0 owner approval remain separate', compression: { gzipLevel: 9, brotliQuality: 11 }, entries, optionalMusicGzipBytes: music.gzipBytes, budgets: { microGzipBytes: 8192, microMeasured: micro?.gzipBytes, managedStandardCandidateBudget: 16384, managedMeasured: managed.gzipBytes, spatialIncrementBudget: 4096, spatialIncrementMeasured: spatial.gzipBytes - micro.gzipBytes, adapterBudget: 1024, adapterMeasured: adapter.gzipBytes, passed: micro.gzipBytes <= 8192 && managed.gzipBytes <= 16384 && spatial.gzipBytes - micro.gzipBytes <= 4096 && adapter.gzipBytes <= 1024 }, dynamicChunks: [], audioMedia: 'SEPARATE FIXTURES — not part of JavaScript bytes', wasmBytes: 0, desktopShell: 'Independent desktop package, excluded from Web entry sizes' };
await mkdir('reports', { recursive: true });
report.releaseGate = 'WP05/WP06 owner-approved engineering budgets; original release goals reported separately';
report.budgets = { ...limits, microMeasured: micro.gzipBytes, managedMeasured: managed.gzipBytes, standardMeasured: standard.gzipBytes, standardSpatialWithAdapterMeasured: standardSpatialWithAdapter, spatialIncrementMeasured: standardSpatial.gzipBytes - standard.gzipBytes, adapterMeasured: adapter.gzipBytes, passed: micro.gzipBytes <= limits.microGzipBytes && standard.gzipBytes <= limits.standardGzipBytes && standardSpatialWithAdapter <= limits.standardSpatialWithAdapterGzipBytes && standardSpatial.gzipBytes - standard.gzipBytes <= limits.spatialIncrementGzipBytes && adapter.gzipBytes <= limits.adapterGzipBytes };
report.originalReleaseGoals = { standardExcessBytes: Math.max(0, standard.gzipBytes - limits.originalStandardGzipBytes), standardSpatialWithAdapterExcessBytes: Math.max(0, standardSpatialWithAdapter - limits.originalStandardSpatialWithAdapterGzipBytes), passed: standard.gzipBytes <= limits.originalStandardGzipBytes && standardSpatialWithAdapter <= limits.originalStandardSpatialWithAdapterGzipBytes };
report.optionalMediaEntries = entries.filter((e) => e.name.includes('media') || e.name === 'music').map(({ name, gzipBytes }) => ({ name, gzipBytes }));
await writeFile('reports/size-current.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (!report.budgets.passed) process.exitCode = 1;
