import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { cargo, rustEnv } from './rust-env.mjs';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const output = '.tools/stress-site'; await mkdir(output, { recursive: true });
const inputs = ['tests/audio-golden/generate-stress.py', 'scripts/stress-fixtures.mjs', 'reports/WP03/golden-qc.json', 'tools/media/sources.lock.json'];
const recipeHash = sha(Buffer.concat(await Promise.all(inputs.map((p) => readFile(p)))));
try {
  const previous = JSON.parse(await readFile(`${output}/receipt.json`, 'utf8'));
  if (previous.recipeHash === recipeHash) {
    const manifest = JSON.parse(await readFile(`${output}/manifest.json`, 'utf8'));
    for (const a of manifest.assets) if (sha(await readFile(`${output}/${a.variants[0].url}`)) !== a.targetHash) throw new Error('Cached stress asset hash mismatch');
    console.log('200 unique stress targets and recipe hash verified.'); process.exit(0);
  }
} catch (e) { if (e.code !== 'ENOENT') throw e; }
const generated = spawnSync('python3', ['tests/audio-golden/generate-stress.py'], { stdio: 'inherit' }); if (generated.status !== 0) process.exit(generated.status ?? 1);
const compile = spawnSync(cargo, ['build', '--locked', '-p', 'audivren-media'], { env: rustEnv, stdio: 'inherit' }); if (compile.status !== 0) process.exit(compile.status ?? 1);
const synthetic = JSON.parse(await readFile('.tools/stress-sources/sources.json', 'utf8'));
const cases = JSON.parse(await readFile('reports/WP03/golden-qc.json', 'utf8')).cases;
const records = [...cases];
for (const [i, source] of synthetic.entries()) {
  const request = { source: source.source, outputDir: '.tools/stress-encoded', codec: 'opus', bitrateKbps: source.channels === 1 ? 64 : 128, licenseRef: source.licenseRef };
  const path = `.tools/stress-sources/request-${i}.json`; await writeFile(path, JSON.stringify(request));
  const result = spawnSync(resolve('target/debug/audivren-media'), ['build', path], { encoding: 'utf8', timeout: 150000, maxBuffer: 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Stress encode ${i}: ${result.stderr}`);
  const report = JSON.parse(result.stdout).value;
  if (report.sourceHash !== source.sourceHash || !report.qc.metadataMatch || !report.qc.finitePcm) throw new Error('Stress source/QC mismatch');
  records.push(report);
  if ((i + 1) % 25 === 0) console.log(`Encoded ${i + 1}/186 distinct generated sources.`);
}
const hashes = new Set(records.map((r) => r.targetHash)); if (hashes.size !== 200) throw new Error(`Need 200 unique target hashes; got ${hashes.size}`);
await rm(`${output}/media`, { recursive: true, force: true }); await mkdir(`${output}/media`, { recursive: true });
const manifest = { schemaVersion: 1, runtimeRange: '>=0.1.0 <0.2.0', buildId: `m0-pressure-${recipeHash.slice(0, 12)}`, requiredFeatures: ['buffer', 'events', 'bus'], idMapVersion: 1, mediaVariants: ['audio/wav', 'audio/ogg; codecs=opus'], assets: [], sounds: [], events: [], params: [], buses: [{ id: 1, parentId: null, name: 'Master', gainDb: 0, mute: false }, ...[2, 3, 4].map((id) => ({ id, parentId: 1, name: `Bus${id}`, gainDb: 0, mute: false }))], banks: [] };
for (const [i, r] of records.entries()) {
  const url = `media/${r.target.split('/').at(-1)}`; await copyFile(r.target, `${output}/${url}`);
  const a = { id: 101 + i, targetHash: r.targetHash, channels: r.sourcePcm.channels, sampleRateHz: r.sourcePcm.sampleRateHz, frames: r.sourcePcm.frames, loop: r.loopFrames, loadPolicy: i < 10 || i === 13 || i % 5 === 0 ? 'resident' : 'on-demand', playbackMode: 'buffer', variants: [{ url, mime: r.mime, bytes: r.targetBytes, codec: r.codec }] };
  manifest.assets.push(a); manifest.sounds.push({ id: 2001 + i, type: 'single', assetId: a.id, gainDb: -18, pitchSemitones: 0 });
  manifest.events.push({ id: 1001 + i, uniqueName: `test.${i}`, actions: [{ op: 'play', soundId: 2001 + i }], busId: 2, priority: 50, maxInstances: 64, cooldownMs: 0 });
}
const alias = { ...manifest.assets[0], id: 901, loadPolicy: 'on-demand' }; manifest.assets.push(alias);
manifest.sounds.push({ id: 2501, type: 'single', assetId: 901, gainDb: -18, pitchSemitones: 0 });
manifest.events.push({ id: 1501, uniqueName: 'test.shared-alias', actions: [{ op: 'play', soundId: 2501 }], busId: 2, priority: 50, maxInstances: 64, cooldownMs: 0 });
const commonAssets = [...Array.from({ length: 10 }, (_, i) => 101 + i), 114], commonEvents = [...Array.from({ length: 10 }, (_, i) => 1001 + i), 1014];
const banks = [{ schemaVersion: 1, buildId: manifest.buildId, id: 3001, assets: commonAssets, events: commonEvents, dependencies: [], budgetBytes: 16 * 1024 * 1024, unloadPolicy: 'stop' }];
for (let scene = 0; scene < 10; scene++) {
  const start = 10 + scene * 19;
  banks.push({ schemaVersion: 1, buildId: manifest.buildId, id: 3002 + scene, assets: [...new Set([...commonAssets, ...Array.from({ length: 19 }, (_, i) => 101 + start + i), 901])], events: [...new Set([...commonEvents, ...Array.from({ length: 19 }, (_, i) => 1001 + start + i), 1501])], dependencies: [3001], budgetBytes: 16 * 1024 * 1024, unloadPolicy: 'stop' });
}
await mkdir(`${output}/banks`, { recursive: true });
for (const b of banks) { const url = `banks/${b.id}.json`; await writeFile(`${output}/${url}`, JSON.stringify(b)); manifest.banks.push({ id: b.id, url, buildId: manifest.buildId }); }
await writeFile(`${output}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
const distribution = { totalAliases: manifest.assets.length, uniqueTargets: hashes.size, originalRecordingTargets: 12, syntheticTargets: 188, codecs: Object.fromEntries(['pcm', 'opus'].map((c) => [c, records.filter((r) => r.codec === c).length])), channels: Object.fromEntries([1, 2].map((c) => [c, records.filter((r) => r.sourcePcm.channels === c).length])), durationSec: { min: Math.min(...records.map((r) => r.sourcePcm.durationSec)), max: Math.max(...records.map((r) => r.sourcePcm.durationSec)), total: records.reduce((n, r) => n + r.sourcePcm.durationSec, 0) }, encodedBytes: records.reduce((n, r) => n + r.targetBytes, 0), pcmAt48kHz: records.reduce((n, r) => n + Math.ceil(r.sourcePcm.frames * 48000 / r.sourcePcm.sampleRateHz) * r.sourcePcm.channels * 4, 0), humanListening: 'PENDING; generated signals are not real music quality evidence' };
await mkdir('reports/WP03A', { recursive: true }); await writeFile('reports/WP03A/fixtures.json', JSON.stringify({ recipeHash, distribution, sources: records.map((r) => ({ source: r.source, sourceHash: r.sourceHash, targetHash: r.targetHash, licenseRef: r.licenseRef, bytes: r.targetBytes, sourcePcm: r.sourcePcm })) }, null, 2) + '\n');
await writeFile(`${output}/receipt.json`, JSON.stringify({ recipeHash, distribution }, null, 2)); console.log(JSON.stringify(distribution));
