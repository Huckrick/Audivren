import { execFileSync, spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, copyFile, readdir, stat, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const lockBytes = await readFile('tools/media/sources.lock.json');
const lock = JSON.parse(lockBytes);
const digest = (data) => createHash('sha256').update(data).digest('hex');
const prefix = resolve('.tools/media'), sources = resolve('.tools/media-sources');
const logs = resolve('reports/local/media-setup'); await mkdir(logs, { recursive: true }); await mkdir(sources, { recursive: true });
const windows = process.platform === 'win32';
if (windows && process.arch !== 'x64') throw new Error('The Windows media tools require an x64 host.');
if (!['darwin', 'linux', 'win32'].includes(process.platform)) throw new Error('Unsupported media tool build host.');
const suffix = windows ? '.exe' : '';
const programs = ['opusenc', 'opusdec'].map((name) => name + suffix);
const receiptFile = resolve(prefix, 'receipt.json');
try {
  const receipt = JSON.parse(await readFile(receiptFile, 'utf8'));
  const names = Object.keys(receipt.binaries);
  if (receipt.lockSha256 === digest(lockBytes) && receipt.host?.os === process.platform && receipt.host?.arch === process.arch && names.length === 2 && names.every((name) => programs.includes(name)) && !(await readdir(resolve(prefix, 'bin'))).some((name) => /^opus(?:info|rtp)(?:\.exe)?$/.test(name)) && (await Promise.all(Object.entries(receipt.binaries).map(async ([name, hash]) => digest(await readFile(resolve(prefix, 'bin', name))) === hash))).every(Boolean)) { console.log('Pinned BSD media tools already installed and hashes verified.'); process.exit(0); }
} catch (e) { if (e.code !== 'ENOENT') throw e; }
if (windows && process.env.MSYSTEM !== 'UCRT64') throw new Error('Build the Windows x64 media tools from an MSYS2 UCRT64 shell.');
const buildPrefix = windows ? execFileSync('cygpath', ['-u', prefix], { encoding: 'utf8' }).trim() : prefix;
const cflags = `-I${buildPrefix}/include -I${buildPrefix}/include/opus`;
const opus = `${buildPrefix}/lib/libopus.a -lm`, ogg = `${buildPrefix}/lib/libogg.a`;
const env = { ...process.env, DEPS_CFLAGS: cflags, DEPS_LIBS: `-L${buildPrefix}/lib -lopus -logg -lm`, OGG_CFLAGS: cflags, OGG_LIBS: ogg, OPUS_CFLAGS: cflags, OPUS_LIBS: opus, OPUSFILE_CFLAGS: cflags, OPUSFILE_LIBS: `${buildPrefix}/lib/libopusfile.a ${opus} ${ogg}`, OPUSURL_CFLAGS: cflags, OPUSURL_LIBS: `${buildPrefix}/lib/libopusurl.a ${buildPrefix}/lib/libopusfile.a ${opus} ${ogg}`, LIBOPUSENC_CFLAGS: cflags, LIBOPUSENC_LIBS: `${buildPrefix}/lib/libopusenc.a ${opus}` };
if (windows) env.LDFLAGS = '-static -static-libgcc';
async function run(command, args, cwd, label) {
  let output = '';
  const code = await new Promise((done, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk.toString(); });
    child.on('error', reject); child.on('close', done);
  });
  await writeFile(resolve(logs, `${label}.log`), output.replaceAll(resolve('.'), '<repo>'));
  if (code !== 0) throw new Error(`${label} exited ${code}; see reports/local/media-setup/${label}.log`);
  return output;
}
await Promise.all(lock.sources.map(async (source) => {
  const archive = resolve(sources, source.archive); let data;
  try { data = await readFile(archive); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!data) { await run('curl', ['--fail', '--location', '--proto', '=https', '--max-time', '120', '--retry', '2', source.url, '-o', archive], sources, `${source.name}-download`); data = await readFile(archive); }
  if (digest(data) !== source.sha256) throw new Error(`${source.name}: checksum mismatch; refused extraction/build`);
}));
for (const source of lock.sources) {
  const listing = await run('tar', ['-tzf', source.archive], sources, `${source.name}-inventory`);
  if (listing.split(/\r?\n/).filter(Boolean).some((p) => !p.startsWith(source.directory + '/') || p.split('/').includes('..'))) throw new Error('Unsafe source archive path');
  await rm(resolve(sources, source.directory), { recursive: true, force: true });
  await run('tar', ['-xzf', source.archive], sources, `${source.name}-extract`);
  const directory = resolve(sources, source.directory);
  console.log(`Building pinned ${source.name} ${source.version} (source SHA verified)`);
  const options = [`--prefix=${buildPrefix}`, '--disable-shared', '--enable-static', ...source.configure];
  if (windows) {
    options.push('--build=x86_64-w64-mingw32');
    await run('bash', ['./configure', ...options], directory, `${source.name}-configure`);
  } else {
    await run('./configure', options, directory, `${source.name}-configure`);
  }
  // The 0.2 tools' legacy non-pkg-config fallback replaces env LIBS and puts
  // opusurl after opusfile. Explicit Make variables preserve static link order.
  const overrides = source.name === 'opus-tools' ? ['OGG_LIBS', 'OPUS_LIBS', 'OPUSFILE_LIBS', 'OPUSURL_LIBS', 'LIBOPUSENC_LIBS'].map((key) => `${key}=${env[key]}`) : [];
  if (source.name === 'opus-tools') {
    // opusinfo is GPL; compile only the required BSD encoder/decoder targets.
    await run('make', ['-j2', ...programs, ...overrides], directory, `${source.name}-build`);
    await mkdir(resolve(prefix, 'bin'), { recursive: true });
    for (const path of programs) await copyFile(resolve(directory, path), resolve(prefix, 'bin', path));
    await rm(resolve(prefix, 'bin', 'opusinfo' + suffix), { force: true });
    await rm(resolve(prefix, 'bin', 'opusrtp' + suffix), { force: true });
  } else {
    await run('make', ['-j2', ...overrides], directory, `${source.name}-build`);
    await run('make', ['install', ...overrides], directory, `${source.name}-install`);
  }
  const noticeDir = `tools/media/licenses/${source.name}-${source.version}`; await mkdir(noticeDir, { recursive: true });
  for (const file of await readdir(directory)) if (/^(COPYING|LICENSE|AUTHORS)(\.|$)/i.test(file) && (await stat(resolve(directory, file))).isFile()) await copyFile(resolve(directory, file), resolve(noticeDir, file));
}
const versions = {};
const binaries = {};
for (const name of programs) {
  versions[name] = (await run(resolve(prefix, 'bin', name), ['--version'], prefix, `${name}-version`)).trim();
  binaries[name] = digest(await readFile(resolve(prefix, 'bin', name)));
}
const receipt = { lockSha256: digest(lockBytes), host: { os: process.platform, arch: process.arch }, versions, binaries, configured: 'static libraries; opusfile HTTP disabled; FLAC via Rust; no third-party DLLs in Web output' };
await writeFile(receiptFile, JSON.stringify(receipt, null, 2) + '\n');
await mkdir('reports/WP03', { recursive: true }); await writeFile('reports/WP03/media-toolchain.json', JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt));
