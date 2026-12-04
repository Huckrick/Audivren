import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, toolRoot, rustEnv } from './rust-env.mjs';

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`Download failed: ${url} (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}
const triples = {
  'darwin-arm64': 'aarch64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin',
  'linux-x64': 'x86_64-unknown-linux-gnu', 'linux-arm64': 'aarch64-unknown-linux-gnu',
  'win32-x64': 'x86_64-pc-windows-msvc', 'win32-arm64': 'aarch64-pc-windows-msvc',
};
const triple = triples[`${process.platform}-${process.arch}`];
if (!triple) throw new Error('Unsupported bootstrap host; install official rustup into .tools manually.');
await mkdir(toolRoot, { recursive: true });
const config = resolve(root, 'rust-toolchain.toml');
let version;
try { version = (await readFile(config, 'utf8')).match(/channel = "([^"]+)"/)?.[1]; }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (!version) {
  const manifest = (await download('https://static.rust-lang.org/dist/channel-rust-stable.toml')).toString();
  version = manifest.match(/\[pkg\.rust\]\nversion = "([\d.]+) /)?.[1];
  if (!version) throw new Error('Cannot resolve official stable Rust version.');
  await writeFile(config, `[toolchain]\nchannel = "${version}"\nprofile = "minimal"\ncomponents = ["rustfmt", "clippy"]\n`);
}
const suffix = process.platform === 'win32' ? '.exe' : '';
const url = `https://static.rust-lang.org/rustup/dist/${triple}/rustup-init${suffix}`;
const installer = await download(url);
const expected = (await download(`${url}.sha256`)).toString().trim().split(/\s+/)[0];
if (createHash('sha256').update(installer).digest('hex') !== expected) throw new Error('rustup-init checksum mismatch.');
const path = resolve(toolRoot, `rustup-init${suffix}`);
await writeFile(path, installer);
await chmod(path, 0o755);
const result = spawnSync(path, ['-y', '--no-modify-path', '--profile', 'minimal', '--default-toolchain', version, '--component', 'rustfmt,clippy'], { env: rustEnv, cwd: root, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Installed project-local Rust ${version}; shell configuration unchanged.`);
