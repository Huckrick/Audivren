import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { rustEnv } from './rust-env.mjs';

const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const rustVersion = (await readFile('rust-toolchain.toml', 'utf8')).match(/channel = "([^"]+)"/)?.[1];
function version(command, args, env = process.env) {
  const result = spawnSync(command, args, { encoding: 'utf8', env });
  return { value: result.stdout?.trim() ?? '', exitCode: result.status ?? 1 };
}
const node = { value: process.versions.node, exitCode: 0 };
const pnpm = version('pnpm', ['--version']);
const rust = version(resolve(rustEnv.CARGO_HOME, 'bin', process.platform === 'win32' ? 'rustc.exe' : 'rustc'), ['--version'], rustEnv);
const cargo = version(resolve(rustEnv.CARGO_HOME, 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo'), ['--version'], rustEnv);
const git = version('git', ['--version']);
const officialNode = resolve('.tools/node/bin/node');
const testNode = existsSync(officialNode) ? { ...version(officialNode, ['--version']), source: 'project-local-official' } : { value: `v${process.versions.node}`, exitCode: 0, source: 'current-node' };
const ok = node.value === manifest.engines.node && pnpm.value === manifest.engines.pnpm && testNode.value === `v${manifest.engines.node}` && rust.value.startsWith(`rustc ${rustVersion} `) && cargo.exitCode === 0 && git.exitCode === 0;
const report = { ok, host: { os: process.platform, arch: process.arch }, node, testNode, pnpm, rust, cargo, git, rustIsProjectLocal: true };
await mkdir('reports', { recursive: true });
await writeFile('reports/toolchain.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (!ok) process.exitCode = 1;
