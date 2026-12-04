import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { checkSite } from './static-site.mjs';
const args = process.argv.slice(2), command = args[0];
if (!['--version', 'whoami', 'login', 'logout', 'deploy'].includes(command)) throw new Error('Allowed commands: --version, whoami, login, logout, deploy [--dry-run]');
if (command !== 'deploy' && args.length !== 1) throw new Error('Unexpected arguments');
if (command === 'deploy') {
  if (args.slice(1).some((a) => a !== '--dry-run')) throw new Error('Only --dry-run accepted; review fixed assets-only config before deployment');
  const config = JSON.parse(await readFile('tools/deploy/wrangler.jsonc', 'utf8'));
  if (Object.keys(config).some((key) => !['$schema', 'name', 'compatibility_date', 'workers_dev', 'assets'].includes(key)) || Object.keys(config.assets).some((key) => !['directory', 'html_handling', 'not_found_handling'].includes(key)) || resolve('tools/deploy', config.assets.directory) !== resolve('.tools/m0-site') || config.assets.not_found_handling !== '404-page') throw new Error('Unexpected dynamic service or artifact path in deploy config');
  await checkSite(); args.push('--config', 'tools/deploy/wrangler.jsonc');
}
const configHome = resolve('.tools/cloudflare/config'); await mkdir(configHome, { recursive: true }); await mkdir('.tools/cloudflare/logs', { recursive: true });
const node = existsSync('.tools/node/bin/node') ? resolve('.tools/node/bin/node') : process.execPath;
const child = spawn(node, ['node_modules/wrangler/bin/wrangler.js', ...args], { stdio: 'inherit', env: { ...process.env, XDG_CONFIG_HOME: configHome, XDG_CACHE_HOME: resolve('.tools/cloudflare/cache'), WRANGLER_LOG_PATH: resolve('.tools/cloudflare/logs'), WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_SEND_METRICS: 'false' } });
child.on('error', (e) => { console.error(e.message); process.exitCode = 1; }); child.on('close', (code) => { process.exitCode = code ?? 1; });
