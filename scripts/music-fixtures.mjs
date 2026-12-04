import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { cargo, rustEnv } from './rust-env.mjs';
const lock = JSON.parse(await readFile('tests/audio-golden/music-source.lock.json', 'utf8'));
let source;
try { source = await readFile(lock.cachePath); } catch (e) {
  if (e.code !== 'ENOENT') throw e;
  await mkdir('.tools', { recursive: true });
  const result = spawnSync('curl', ['--fail', '--location', '--proto', '=https', '--max-time', '180', '--retry', '2', lock.download, '-o', lock.cachePath], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Fixed CC0 master download failed', { cause: e });
  source = await readFile(lock.cachePath);
}
if (source.length !== lock.bytes || createHash('sha256').update(source).digest('hex') !== lock.sha256) throw new Error('Lossless music master missing or checksum mismatch; use the fixed source download, never a lossy substitute');
const build = spawnSync(cargo, ['build', '--release', '--locked', '-p', 'audivren-media'], { env: rustEnv, stdio: 'inherit' });
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);
const mediaCli = resolve(rustEnv.CARGO_TARGET_DIR, 'release', process.platform === 'win32' ? 'audivren-media.exe' : 'audivren-media');
const directory = '.tools/music-site'; await mkdir(directory, { recursive: true }); await mkdir('.tools/music-build', { recursive: true });
let previous = [];
try { previous = JSON.parse(await readFile('reports/WP03B/music-qc.json', 'utf8')).records; } catch (e) { if (e.code !== 'ENOENT') throw e; }
const records = []; const variants = [192, 256, 320].map((rate, i) => ({ id: 5001 + i, codec: 'opus', bitrateKbps: rate, kind: 'full-bgm', title: `${rate}kbps VBR · Aria 299.52s` }));
variants.push({ id: 6001, codec: 'opus', bitrateKbps: 256, kind: 'loop-probe', title: '1s real music excerpt · ordinary loop', trimFrames: { startFrame: 11520000, endFrame: 11616000 } });
variants.push({ id: 6101, codec: 'pcm', kind: 'quality-reference', title: '20s lossless PCM audition reference', trimFrames: { startFrame: 11520000, endFrame: 13440000 } });
for (const [i, bitrateKbps] of [192, 256, 320].entries()) variants.push({ id: 6201 + i, codec: 'opus', bitrateKbps, kind: 'quality-excerpt', title: `20s matched excerpt · ${bitrateKbps}kbps`, trimFrames: { startFrame: 11520000, endFrame: 13440000 } });
for (const [i, v] of variants.entries()) {
  const request = { source: lock.cachePath, outputDir: '.tools/music-build', codec: v.codec, ...(v.bitrateKbps ? { bitrateKbps: v.bitrateKbps } : {}), ...(v.trimFrames ? { trimFrames: v.trimFrames } : {}), licenseRef: 'ishizaka-goldberg-cc0' };
  const path = `.tools/music-build/request-${i}.json`; await writeFile(path, JSON.stringify(request));
  let report = previous.find((r) => r.assetId === v.id && r.sourceHash === lock.sha256 && r.codec === v.codec && (r.encoder.bitrateKbps ?? null) === (v.bitrateKbps ?? null) && (r.trimFrames?.startFrame ?? null) === (v.trimFrames?.startFrame ?? null) && (r.trimFrames?.endFrame ?? null) === (v.trimFrames?.endFrame ?? null));
  if (report) {
    try { const data = await readFile(report.target); if (data.length !== report.targetBytes || createHash('sha256').update(data).digest('hex') !== report.targetHash) report = undefined; } catch (e) { if (e.code !== 'ENOENT') throw e; report = undefined; }
  }
  if (!report || process.argv.includes('--fresh')) {
    console.log(`Encoding ${v.title} from verified lossless master.`);
    const result = spawnSync(mediaCli, ['build', path], { encoding: 'utf8', timeout: 180000, maxBuffer: 1024 * 1024 });
    if (result.error) throw new Error(`Could not encode ${v.title}: ${result.error.message}`, { cause: result.error });
    if (result.status !== 0) throw new Error(`Music encode failed for ${v.title} (${result.status ?? result.signal}): ${result.stderr}`);
    report = JSON.parse(result.stdout).value;
  } else console.log(`Verified existing ${v.title} source/target hashes.`);
  if (!report.qc.metadataMatch || !report.qc.finitePcm || report.targetBytes > 26214400 || (report.levelDeltaDb !== null && Math.abs(report.levelDeltaDb) > 1)) throw new Error('Music metadata/size/level QC rejected');
  const url = report.target.split('/').at(-1); await copyFile(report.target, `${directory}/${url}`);
  records.push({ ...report, assetId: v.id, kind: v.kind, title: v.title, url, nominalKbps: v.bitrateKbps ?? null, actualAverageKbps: report.targetBytes * 8 / report.sourcePcm.durationSec / 1000 });
}
const manifest = { schemaVersion: 1, runtimeRange: '>=0.1.0 <0.2.0', buildId: `m0-music-${lock.sha256.slice(0, 12)}`, requiredFeatures: ['media', 'bus'], idMapVersion: 1, mediaVariants: ['audio/ogg; codecs=opus', 'audio/wav'], assets: records.map((r) => ({ id: r.assetId, targetHash: r.targetHash, channels: r.sourcePcm.channels, frames: r.sourcePcm.frames, sampleRateHz: r.sourcePcm.sampleRateHz, loop: null, loadPolicy: 'media', playbackMode: 'media', variants: [{ url: r.url, mime: r.mime, bytes: r.targetBytes, codec: r.codec }], title: r.title, kind: r.kind, nominalKbps: r.nominalKbps, actualAverageKbps: r.actualAverageKbps, levelDeltaDb: r.levelDeltaDb })), sounds: [], events: [], params: [], buses: [{ id: 1, name: 'Master', parentId: null, gainDb: 0, mute: false }, ...[2, 3, 4].map((id) => ({ id, name: `Bus${id}`, parentId: 1, gainDb: 0, mute: false }))], banks: [] };
await writeFile(`${directory}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
await writeFile(`${directory}/credits.json`, JSON.stringify({ title: lock.title, composer: lock.composer, performer: lock.performer, producer: lock.producer, license: lock.license, licenseUrl: lock.licenseUrl, sourcePage: lock.sourcePage, sourceHash: lock.sha256 }, null, 2) + '\n');
await mkdir('reports/WP03B', { recursive: true }); await writeFile('reports/WP03B/music-qc.json', JSON.stringify({ source: lock, records, humanListening: 'PENDING OWNER', ordinaryLoop: 'NOT gapless / not sample-accurate Media looping', physicalDevices: 'NOT RUN' }, null, 2) + '\n');
console.log(JSON.stringify(records.map((r) => ({ id: r.assetId, seconds: r.sourcePcm.durationSec, nominalKbps: r.nominalKbps, averageKbps: r.actualAverageKbps, bytes: r.targetBytes }))));
