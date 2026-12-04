import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { cargo, rustEnv } from './rust-env.mjs';
const digest = (b) => createHash('sha256').update(b).digest('hex');
const compiled = spawnSync(cargo, ['build', '--locked', '-p', 'audivren-media'], { env: rustEnv, stdio: 'inherit' });
if (compiled.status !== 0) process.exit(compiled.status ?? 1);
const receipt = JSON.parse(await readFile('.tools/media/receipt.json', 'utf8'));
if (receipt.lockSha256 !== digest(await readFile('tools/media/sources.lock.json'))) throw new Error('Media tool lock changed; rerun setup:media');
for (const [name, hash] of Object.entries(receipt.binaries)) if (digest(await readFile(`.tools/media/bin/${name}`)) !== hash) throw new Error('Media tool binary hash changed');
const directory = '.tools/media-golden'; await mkdir(directory, { recursive: true });
const browser = '.tools/media-browser'; await rm(browser, { force: true, recursive: true }); await mkdir(browser, { recursive: true });
const sources = JSON.parse(await readFile('tests/audio-golden/kenney/SOURCES.json', 'utf8'));
const cases = sources.files.map((f) => ({ source: `tests/audio-golden/kenney/${f.file}`, hash: f.sha256, licenseRef: 'kenney-ui-cc0', codec: 'opus', bitrateKbps: 96 }));
cases.push({ source: 'tests/audio-golden/stereo.wav', licenseRef: 'internal-synthetic', codec: 'opus', bitrateKbps: 128 });
cases.push({ source: 'tests/audio-golden/loop.wav', licenseRef: 'internal-synthetic', codec: 'pcm', loopFrames: { startFrame: 0, endFrame: 4800 } });
const reports = [];
for (const [i, spec] of cases.entries()) {
  if (spec.hash && digest(await readFile(spec.source)) !== spec.hash) throw new Error('Source changed');
  const request = { ...spec, outputDir: directory }; delete request.hash;
  const path = `${directory}/request-${i}.json`; await writeFile(path, JSON.stringify(request));
  const result = spawnSync(resolve('target/debug/audivren-media'), ['build', path], { encoding: 'utf8', timeout: 150000, maxBuffer: 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Media case ${i}: ${result.stderr}`);
  const report = JSON.parse(result.stdout).value;
  if (!report.qc.finitePcm || !report.qc.metadataMatch) throw new Error('QC metadata/finite check failed');
  if (report.levelDeltaDb !== null && Math.abs(report.levelDeltaDb) > 1) throw new Error('Level shift exceeds 1dB; manual quality review required');
  const basename = report.target.split('/').at(-1); await copyFile(report.target, `${browser}/${basename}`);
  await copyFile(spec.source, `${browser}/source-${i}.wav`);
  report.auditionSourceUrl = `source-${i}.wav`;
  reports.push(report);
}
// Re-encoding the same master with deterministic serial must preserve bytes on this host/toolchain.
const repeated = spawnSync(resolve('target/debug/audivren-media'), ['build', `${directory}/request-0.json`], { encoding: 'utf8', timeout: 150000 });
if (repeated.status !== 0 || JSON.parse(repeated.stdout).value.targetHash !== reports[0].targetHash) throw new Error('Reproducibility failed');
await writeFile(`${browser}/manifest.json`, JSON.stringify(reports.map((r) => ({ ...r, url: r.target.split('/').at(-1) })), null, 2) + '\n');
await mkdir('reports/WP03', { recursive: true });
await writeFile('reports/WP03/golden-qc.json', JSON.stringify({ cases: reports, reproducibility: 'PASS same host and pinned toolchain; no arbitrary cross-platform promise', humanListening: 'PENDING', physicalDevices: 'NOT RUN' }, null, 2) + '\n');
console.log(`Media QC: ${reports.length} cases (12 original Kenney CC0 WAV recordings + stereo/PCM loop signals), reference decode + level/length/hash passed.`);
