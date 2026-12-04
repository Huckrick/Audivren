import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
try {
  await access('references');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  console.log('Archive check skipped: the original design materials are outside the public source tree.');
  process.exit(0);
}
const inventory = JSON.parse(await readFile('docs/archive-inventory.json', 'utf8'));
let checked = 0, localOnlyMissing = 0;
for (const entry of inventory.entries) {
  const localOnly = entry.archived.includes('/.work/') || entry.archived.endsWith('/.DS_Store');
  try { await access(entry.archived); }
  catch (error) { if (error.code === 'ENOENT' && localOnly) { localOnlyMissing++; continue; } throw error; }
  const bytes = await readFile(entry.archived);
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256 || bytes.length !== entry.bytes) throw new Error(`Archive differs: ${entry.archived}`);
  checked++;
}
console.log(`Archive integrity: ${checked} files verified; ${localOnlyMissing} optional local-history files absent. Initial migration verified all ${inventory.verifiedFiles} files.`);
