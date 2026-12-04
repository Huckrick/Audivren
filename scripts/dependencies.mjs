import { readdir, readFile, realpath, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cargo, root, rustEnv } from './rust-env.mjs';

const upstream = JSON.parse(await readFile('docs/third-party/upstream/sources.json', 'utf8'));
const supplements = new Map(upstream.flatMap((item) => item.packages.map((id) => [id, item])));
const records = new Map();
async function add(record, directory) {
  const id = `${record.ecosystem}:${record.name}@${record.version}`;
  if (records.has(id)) return;
  const files = (await readdir(directory, { withFileTypes: true })).filter((f) => f.isFile() && /^(licen[cs]e|copying|copyright|notice)([._-]|$)/i.test(f.name));
  const notices = [];
  const dest = `docs/third-party/licenses/${record.ecosystem}/${record.name.replaceAll('/', '__').replaceAll('@', '')}-${record.version}`;
  if (files.length) await mkdir(dest, { recursive: true });
  for (const file of files) {
    const data = await readFile(resolve(directory, file.name));
    const path = `${dest}/${file.name}`;
    await writeFile(path, data);
    notices.push({ path, sha256: createHash('sha256').update(data).digest('hex') });
  }
  const supplement = supplements.get(id);
  if (!notices.length && supplement) {
    const path = 'docs/third-party/upstream/' + supplement.file;
    const sha256 = createHash('sha256').update(await readFile(path)).digest('hex');
    if (sha256 !== supplement.sha256) throw new Error('Upstream license hash mismatch: ' + id);
    notices.push({ path, sha256, source: supplement.source, kind: supplement.kind });
  }
  const distribution = record.name === 'three' ? 'Host scene in Showcase and Studio static export' :
    record.ecosystem === 'native' ? 'Local media toolchain, packaged in desktop Studio' :
    record.ecosystem === 'npm' ? 'Studio UI, examples or development tooling, depending on entry' :
    'Locked Rust workspace including desktop Studio, CLI and platform-specific/build dependencies';
  records.set(id, { ...record, notices, distribution, webRuntimeBytes: 0, modifications: 'none', vulnerabilityReview: 'See reports/dependency-audit.json; license metadata is not a vulnerability scan' });
}
async function collectNpmPackageDirs() {
  const licenseScan = spawnSync('pnpm', ['licenses', 'list', '--json'], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (licenseScan.status === 0) {
    const dirs = [];
    for (const packages of Object.values(JSON.parse(licenseScan.stdout))) {
      for (const item of packages) dirs.push(...item.paths);
    }
    return dirs;
  }
  // Offline fallback when pnpm binary is unavailable: BFS reachable installed packages from workspace node_modules (excludes orphaned .pnpm dirs)
  const roots = [resolve(root, 'node_modules')];
  for (const parent of ['packages', 'apps']) {
    try {
      for (const d of await readdir(resolve(root, parent), { withFileTypes: true })) {
        if (d.isDirectory()) roots.push(resolve(root, parent, d.name, 'node_modules'));
      }
    } catch { /* ignore */ }
  }
  const visited = new Set();
  const queue = [];
  const enqueueNm = async (nmDir) => {
    let entries;
    try { entries = await readdir(nmDir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name === '.pnpm' || entry.name === '.bin' || entry.name.startsWith('.')) continue;
      if (entry.name.startsWith('@')) {
        let scoped;
        try { scoped = await readdir(resolve(nmDir, entry.name), { withFileTypes: true }); } catch { continue; }
        for (const pkg of scoped) {
          try {
            const real = await realpath(resolve(nmDir, entry.name, pkg.name));
            if (!visited.has(real)) { visited.add(real); queue.push(real); }
          } catch { /* ignore broken symlink */ }
        }
      } else {
        try {
          const real = await realpath(resolve(nmDir, entry.name));
          if (!visited.has(real)) { visited.add(real); queue.push(real); }
        } catch { /* ignore broken symlink */ }
      }
    }
  };
  for (const r of roots) await enqueueNm(r);
  for (let i = 0; i < queue.length; i++) {
    const pkgDir = queue[i];
    // Walk both nested node_modules and pnpm sibling node_modules (<store>/node_modules/<pkg> -> <store>/node_modules)
    await enqueueNm(resolve(pkgDir, 'node_modules'));
    const parent = dirname(pkgDir);
    if (parent.endsWith('node_modules')) await enqueueNm(parent);
    else if (dirname(parent).endsWith('node_modules')) await enqueueNm(dirname(parent));
  }
  return [...visited];
}

// The installed npm graph is platform-specific. Keep checked-in notices from other hosts.
const npmDirs = await collectNpmPackageDirs();
for (const path of npmDirs) {
  let p;
  try { p = JSON.parse(await readFile(resolve(path, 'package.json'), 'utf8')); } catch { continue; }
  if (!p.name || !p.version) continue;
  if (p.name.startsWith('@audivren/') && p.private) continue;
  const license = typeof p.license === 'string' ? p.license : p.license?.type;
  const repo = typeof p.repository === 'string' ? p.repository : p.repository?.url;
  let upstream = repo ?? p.homepage ?? `https://www.npmjs.com/package/${p.name}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(upstream)) upstream = `https://github.com/${upstream}`;
  upstream = upstream.replace(/^git\+ssh:\/\/git@github.com\//, 'https://github.com/');
  await add({ ecosystem: 'npm', name: p.name, version: p.version, license: license ?? null, upstream }, path);
}
const result = spawnSync(cargo, ['metadata', '--format-version', '1', '--locked'], { cwd: root, env: rustEnv, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
if (result.status !== 0) { console.error(result.stderr); process.exit(result.status ?? 1); }
const metadata = JSON.parse(result.stdout);
for (const p of metadata.packages.filter((p) => p.source)) {
  await add({ ecosystem: 'cargo', name: p.name, version: p.version, license: p.license, upstream: p.repository ?? `https://crates.io/crates/${p.name}`, source: p.source }, dirname(p.manifest_path));
}
const native = JSON.parse(await readFile('tools/media/sources.lock.json', 'utf8'));
for (const source of native.sources) await add({ ecosystem: 'native', name: source.name, version: source.version, license: source.license, upstream: source.upstream, source: source.url, sourceSha256: source.sha256, ...(source.archiveAdditionalLicense ? { archiveAdditionalLicense: source.archiveAdditionalLicense, includedTargets: source.includedTargets, excludedTargets: source.excludedTargets } : {}) }, `tools/media/licenses/${source.name}-${source.version}`);
const dependencies = [...records.values()].sort((a, b) => `${a.ecosystem}:${a.name}@${a.version}`.localeCompare(`${b.ecosystem}:${b.name}@${b.version}`));
const missing = dependencies.filter((p) => !p.license);
const report = {
  scope: 'Installed npm host graph + complete locked Cargo metadata. Other npm target-specific optional binaries remain in pnpm-lock.yaml and require target-host audit before distribution.',
  host: { os: process.platform, arch: process.arch },
  lockfiles: Object.fromEntries(await Promise.all(['pnpm-lock.yaml', 'Cargo.lock'].map(async (path) => [path, createHash('sha256').update(await readFile(path)).digest('hex')]))),
  dependencies, missingLicenseMetadata: missing.map((p) => `${p.name}@${p.version}`),
  licenseTextNotPackaged: dependencies.filter((p) => !p.notices.some((n) => n.kind !== 'upstream-statement')).map((p) => `${p.ecosystem}:${p.name}@${p.version}`),
};
await mkdir('reports', { recursive: true });
await writeFile('reports/dependencies.json', JSON.stringify(report, null, 2) + '\n');
const components = dependencies.map((p) => ({ type: 'library', name: p.name, version: p.version, 'bom-ref': `${p.ecosystem}:${p.name}@${p.version}`, licenses: p.license ? [{ expression: p.license.replace('Apache-2.0/MIT', 'Apache-2.0 OR MIT').replace('MIT/Apache-2.0', 'MIT OR Apache-2.0') }] : [], externalReferences: [{ type: 'website', url: p.upstream.replace(/^git\+/, '').replace(/\.git$/, '') }] }));
await writeFile('reports/sbom.cdx.json', JSON.stringify({ bomFormat: 'CycloneDX', specVersion: '1.6', version: 1, components }, null, 2) + '\n');
console.log(JSON.stringify({ dependencies: dependencies.length, licenses: [...new Set(dependencies.map((p) => p.license))].sort(), missingLicenseMetadata: missing.length, licenseTextsNotPackaged: report.licenseTextNotPackaged, noticesDirectory: relative(root, resolve('docs/third-party/licenses')) }, null, 2));
if (missing.length) process.exitCode = 1;
