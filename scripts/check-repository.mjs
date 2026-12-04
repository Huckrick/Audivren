import { spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { root } from './rust-env.mjs';
const result = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' });
if (result.status !== 0) throw new Error('Cannot inspect repository inventory');
const files = [...new Set(result.stdout.split('\0').filter(Boolean))];
const failures = [];
for (const file of files) {
  if (/^(\.tools|node_modules|target|dist)\//.test(file) || file.includes('/.work/') || /\.env(?:\.|$)|\.(pem|key|p12|pfx)$/.test(file)) failures.push({ file, reason: 'Generated/private artifact tracked' });
  if (!/\.(?:md|json|yaml|yml|ts|mjs|rs|toml|txt|js|css|html)$/.test(file) && !['LICENSE', '.gitignore', '.npmrc', '.node-version'].includes(file)) continue;
  const text = await readFile(file, 'utf8');
  if (text.includes(root.replace(/\/$/, ''))) failures.push({ file, reason: 'Local absolute workspace path' });
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text)) failures.push({ file, reason: 'Private key material' });
}
await mkdir('reports', { recursive: true });
await writeFile('reports/repository-hygiene.json', JSON.stringify({ scope: 'Tracked and non-ignored files; basic artifact/path/private-key checks, not a comprehensive secret scanner', filesChecked: files.length, failures }, null, 2) + '\n');
console.log(`Repository inventory: ${files.length} files, ${failures.length} hygiene failures.`);
if (failures.length) { console.error(JSON.stringify(failures)); process.exitCode = 1; }
