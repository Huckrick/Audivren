import { spawnSync } from 'node:child_process';
import { cargo, root, rustEnv } from './rust-env.mjs';
const result = spawnSync(cargo, process.argv.slice(2), { cwd: root, env: rustEnv, stdio: 'inherit' });
if (result.error) console.error('Project Rust unavailable; run pnpm setup:rust.', result.error.code);
process.exit(result.status ?? 1);
