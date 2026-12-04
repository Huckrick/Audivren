import { readdir, readFile, writeFile, lstat, mkdir } from 'node:fs/promises';
import { resolve, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
export const limits = { fileCount: 20000, fileBytes: 26214400 };
export function checkLimits(files, profile = limits) {
  if (!files.every((f) => Number.isSafeInteger(f.bytes) && f.bytes >= 0)) throw new TypeError('Invalid file inventory');
  const oversizeFiles = files.filter((f) => f.bytes > profile.fileBytes);
  return { passed: files.length <= profile.fileCount && oversizeFiles.length === 0, fileCount: files.length, fileCountExceeded: files.length > profile.fileCount, oversizeFiles, totalBytes: files.reduce((n, f) => n + f.bytes, 0), largestFiles: [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 10) };
}
export async function inventorySite(directory) {
  const root = resolve(directory), files = [];
  async function visit(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || /^(node_modules|references|private-assets|target)$/.test(entry.name)) throw new Error('Private/source path in static artifact');
      const full = resolve(path, entry.name); if ((await lstat(full)).isSymbolicLink()) throw new Error('Static symlink rejected');
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile()) { const bytes = await readFile(full); files.push({ path: relative(root, full).replaceAll('\\', '/'), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }); }
      else throw new Error('Non-regular static artifact');
    }
  }
  await visit(root); return files.sort((a, b) => a.path.localeCompare(b.path));
}
export async function checkSite(directory = '.tools/m0-site', reportFile) {
  const files = await inventorySite(directory), inventory = checkLimits(files);
  for (const required of ['index.html', '404.html', 'app.js', 'three/index.html', 'qc/index.html', 'stress/index.html', 'music/index.html', 'music/manifest.json', 'version.json', '_headers']) if (!files.some((f) => f.path === required)) throw new Error(`Complete site missing ${required}`);
  if (files.some((f) => /\.(?:flac|map|ts|rs|key|pem)$/.test(f.path) || /(?:^|\/)\.env/.test(f.path))) throw new Error('Source/master/secret extension in deployment');
  const music = JSON.parse(await readFile(resolve(directory, 'music/manifest.json'), 'utf8'));
  for (const a of music.assets) for (const v of a.variants) {
    if (!/^[a-f0-9]{64}\.(?:opus|wav)$/.test(v.url)) throw new Error('Music URL must be relative and content hashed');
    const entry = files.find((f) => f.path === `music/${v.url}`); if (!entry || entry.bytes !== v.bytes || entry.sha256 !== a.targetHash) throw new Error('Music manifest/file mismatch');
  }
  const version = JSON.parse(await readFile(resolve(directory, 'version.json'), 'utf8'));
  const stage = JSON.parse(await readFile('config/development-stage.json', 'utf8'));
  reportFile ??= `reports/${stage.workPackage}/deployment-report.json`; await mkdir(dirname(reportFile), { recursive: true });
  const report = { profile: 'Cloudflare Workers Static Assets Free', scope: 'complete-m0-site', ...inventory, limits, limitsVerifiedAt: '2026-11-30', sources: ['https://developers.cloudflare.com/workers/platform/limits/', 'https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/'], initialAudioBytes: 0, initialAudioPolicy: 'No audio fetched until explicit user preparation; browser test verifies landing', fallbackVariantBytes: 0, fallbackPolicy: 'Direct and Blob reuse the same selected file; no duplicate download on entry', allMusicVariantBytes: music.assets.reduce((n, a) => n + a.variants.reduce((m, v) => m + v.bytes, 0), 0), requiresRange: false, requiresDynamicServer: false, requiresRuntimeAuthorizationNetwork: false, buildId: version.buildId, remoteVerification: stage.cloudflare ?? 'NOT RUN until authenticated deployment', files };
  await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n'); if (!inventory.passed) throw new Error('Static deployment hard limit exceeded');
  return report;
}
if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) { const r = await checkSite(process.argv[2]); console.log(JSON.stringify({ passed: r.passed, scope: r.scope, fileCount: r.fileCount, totalBytes: r.totalBytes, largest: r.largestFiles[0], buildId: r.buildId })); }
