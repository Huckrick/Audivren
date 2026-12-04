import { spawnSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cargo, root, rustEnv } from './rust-env.mjs';

const args = process.argv.slice(2);
const useWeb = args.includes('--web');
const useTauri = !useWeb || args.includes('--tauri');
const autoOpen = args.includes('--open');
const portArgIndex = args.indexOf('--port');
const port = portArgIndex >= 0 && args[portArgIndex + 1] ? args[portArgIndex + 1] : (process.env.AUDIVREN_STUDIO_PORT ?? '4399');

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const stage = JSON.parse(readFileSync(resolve(root, 'config/development-stage.json'), 'utf8'));

console.log(`\n=== Audivren Studio Launcher (v${pkg.version} · ${stage.workPackage}) ===`);
console.log('Building latest Studio UI and static three.js export template...');

const buildRes = spawnSync(process.execPath, [resolve(root, 'scripts/build-studio.mjs')], {
  cwd: root,
  stdio: 'inherit',
});
if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);

if (useTauri) {
  console.log('Launching Tauri 2 desktop Studio...');
  const child = spawn(cargo, ['run', '-p', 'audivren-studio-app', '--locked'], {
    cwd: root,
    env: rustEnv,
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 0));
} else {
  const url = `http://127.0.0.1:${port}`;
  console.log(`Starting loopback Studio host on ${url} ...`);
  const child = spawn(cargo, ['run', '-p', 'audivren-studio', '--locked'], {
    cwd: root,
    env: { ...rustEnv, AUDIVREN_STUDIO_PORT: String(port) },
    stdio: ['inherit', 'pipe', 'inherit'],
  });

  let opened = false;
  child.stdout.on('data', (chunk) => {
    const text = chunk.toString();
    process.stdout.write(text);
    if (autoOpen && !opened && text.includes('Audivren Studio ready')) {
      opened = true;
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
      const openArgs = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
      spawn(opener, openArgs, { stdio: 'ignore', detached: true }).unref();
    }
  });

  const shutdown = () => {
    child.kill('SIGTERM');
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  child.on('exit', (code) => process.exit(code ?? 0));
}
