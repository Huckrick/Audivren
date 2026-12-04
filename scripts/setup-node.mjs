import { readFile, mkdir, writeFile, rm, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

// Optional official runtime for hardened app hosts that cannot dlopen third-party N-API modules.
const version = JSON.parse(await readFile('package.json', 'utf8')).engines.node;
if (!['darwin', 'linux'].includes(process.platform) || !['arm64', 'x64'].includes(process.arch)) throw new Error('Use an official Node installation on this bootstrap host.');
const file = `node-v${version}-${process.platform}-${process.arch}.tar.gz`;
async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`Node download failed (${r.status})`); return Buffer.from(await r.arrayBuffer());
}
await mkdir('.tools', { recursive: true });
const base = `https://nodejs.org/dist/v${version}`;
const sums = (await download(`${base}/SHASUMS256.txt`)).toString();
const expected = sums.split('\n').find((s) => s.endsWith(`  ${file}`))?.split(/\s+/)[0];
if (!expected) throw new Error('Official Node checksum missing');
const archive = await download(`${base}/${file}`);
if (createHash('sha256').update(archive).digest('hex') !== expected) throw new Error('Official Node checksum mismatch');
await writeFile(resolve('.tools', file), archive);
const result = spawnSync('tar', ['-xzf', resolve('.tools', file), '-C', '.tools'], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
await rm('.tools/node', { recursive: true, force: true });
await rename(resolve('.tools', file.replace('.tar.gz', '')), '.tools/node');
await rm(resolve('.tools', file));
await writeFile('.tools/node-provenance.json', JSON.stringify({ version, source: `${base}/${file}`, sha256: expected }, null, 2) + '\n');
console.log(`Official Node ${version} installed under .tools/node; global configuration unchanged.`);
