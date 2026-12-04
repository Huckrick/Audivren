import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const localNode = resolve('.tools/node/bin/node');
const runtime = existsSync(localNode) ? localNode : process.execPath;
const result = spawnSync(runtime, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(result.status ?? 1);
