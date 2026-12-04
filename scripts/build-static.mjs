import { writeFile, readFile, mkdir, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildDemo } from './build-demo.mjs';
import { inventorySite, checkSite } from './static-site.mjs';
await buildDemo();
await cp('LICENSE', '.tools/m0-site/LICENSE.txt');
await cp('docs/third-party/RUNTIME_NOTICES.txt', '.tools/m0-site/RUNTIME_NOTICES.txt');
await cp('.tools/stress-pack', '.tools/m0-site/stress-pack', { recursive: true });
const headers = ['/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff'];
for (const folder of ['music', 'stress', 'qc']) {
  headers.push(`/${folder}/*.opus\n  Content-Type: audio/ogg; codecs=opus\n  Cache-Control: public, max-age=31536000, immutable`);
  headers.push(`/${folder}/*.wav\n  Content-Type: audio/wav`);
}
await writeFile('.tools/m0-site/_headers', headers.join('\n\n') + '\n');
const files = await inventorySite('.tools/m0-site');
const buildId = 'm0-' + createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 20);
await writeFile('.tools/m0-site/version.json', JSON.stringify({ buildId, phase: 'WP03B', schemaVersion: 1, ...JSON.parse(await readFile('config/brand.json', 'utf8')) }, null, 2) + '\n');
const stage = JSON.parse(await readFile('config/development-stage.json', 'utf8'));
await mkdir(`reports/${stage.workPackage}`, { recursive: true }); const report = await checkSite();
console.log(JSON.stringify({ output: '.tools/m0-site', buildId, fileCount: report.fileCount, totalBytes: report.totalBytes, largestFileBytes: report.largestFiles[0].bytes, noDynamicWorker: true }));
