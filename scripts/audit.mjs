import { spawnSync } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
const result = spawnSync('pnpm', ['audit', '--json'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
let npm;
try { npm = JSON.parse(result.stdout); }
catch { npm = { status: 'ERROR', detail: 'Registry audit response unavailable' }; }
const report = { tool: 'pnpm audit 11.25.0', npm, exitCode: result.status ?? 1, rust: { status: 'NOT RUN', reason: 'cargo-audit not installed in WP00; required before release dependency approval' } };
await mkdir('reports', { recursive: true }); await writeFile('reports/dependency-audit.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ npmExitCode: result.status, npmSummary: npm.metadata?.vulnerabilities ?? npm.status ?? npm.error ?? 'See report', rust: report.rust }, null, 2));
process.exitCode = result.status ?? 1;
