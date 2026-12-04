import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const install = process.argv.includes('--install');
const args = install ? ['install', 'chromium', '--only-shell', ...process.argv.slice(2).filter((a) => a !== '--install')] : ['test', ...process.argv.slice(2)];
const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', ...args], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: resolve('.tools/playwright') }, stdio: 'inherit' });
process.exit(result.status ?? 1);
