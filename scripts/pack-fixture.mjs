import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const manifest = JSON.parse(await readFile('.tools/stress-site/manifest.json', 'utf8'));
const entries = [], data = [], seen = new Set(); let offset = 0;
for (const a of manifest.assets) {
  const v = a.variants[0]; if (seen.has(v.url)) continue; seen.add(v.url);
  const bytes = await readFile(`.tools/stress-site/${v.url}`);
  if (bytes.length !== v.bytes || createHash('sha256').update(bytes).digest('hex') !== a.targetHash) throw new Error('Pack fixture source mismatch');
  entries.push({ url: v.url, offset, bytes: bytes.length, hash: a.targetHash }); data.push(bytes); offset += bytes.length;
}
await mkdir('.tools/stress-pack', { recursive: true });
await writeFile('.tools/stress-pack/stress.pack', Buffer.concat(data));
await writeFile('.tools/stress-pack/index.json', JSON.stringify({ prototype: true, defaultProductionFormat: false, buildId: manifest.buildId, bytes: offset, entries, meaning: 'Concatenation of complete independently decodable original files + bounded separate JSON offsets; whole GET, no Range/streaming protocol' }, null, 2) + '\n');
console.log(`Test-only whole-GET pack: ${entries.length} complete unique files, ${offset} bytes.`);
