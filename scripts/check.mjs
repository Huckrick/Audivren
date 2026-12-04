import { spawn } from 'node:child_process';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { root } from './rust-env.mjs';

const commands = [
  ['doctor'], ['archive:verify'], ['generate:check'], ['lint'], ['typecheck'], ['test'], ['build'], ['build:studio'], ['media:verify'], ['stress:fixtures'], ['stress:pack'], ['music:fixtures'], ['compiler:verify'],
  ['rust', 'build', '-p', 'audivren-studio', '--locked'], ['test:browser'], ['build:static'],
  ['rust', 'fmt', '--all', '--', '--check'], ['rust', 'clippy', '--workspace', '--all-targets', '--locked', '--', '-D', 'warnings'],
  ['rust', 'test', '--workspace', '--locked'], ['size'], ['dependencies:report'], ['repository:check'],
];
const stage = JSON.parse(await readFile('config/development-stage.json', 'utf8'));
const workPackage = process.argv.find((x) => x.startsWith('--wp='))?.slice(5) ?? stage.workPackage;
if (!/^WP\d{2}[AB]?$/.test(workPackage)) throw new Error('Invalid work package');
await mkdir('reports/local', { recursive: true });
const results = [];
for (const args of commands) {
  const command = `pnpm run ${args.join(' ')}`;
  console.log(`\n${command}`);
  const start = performance.now(); let log = '';
  const exitCode = await new Promise((done) => {
    const child = spawn('pnpm', ['run', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => {
      const text = data.toString().replaceAll(root, '<repo>/'); log += text; process.stdout.write(text);
    });
    child.on('error', (error) => { log += error.message.replaceAll(root, '<repo>/'); done(1); });
    child.on('close', (code) => done(code ?? 1));
  });
  const file = `reports/local/${String(results.length + 1).padStart(2, '0')}-${args[0].replaceAll(':', '-')}.log`;
  await writeFile(file, log);
  results.push({ command, exitCode, durationMs: Math.round(performance.now() - start), log: file });
}
const browser = JSON.parse(await readFile('reports/local/playwright.json', 'utf8'));
const unit = JSON.parse(await readFile('reports/local/vitest.json', 'utf8'));
const browserCases = [];
function visit(suites) {
  for (const suite of suites) {
    for (const spec of suite.specs ?? []) browserCases.push({ name: spec.title, passed: spec.ok, evidence: spec.tests.flatMap((t) => t.results.flatMap((r) => (r.attachments ?? []).filter((a) => a.contentType === 'application/json' && a.body).map((a) => JSON.parse(Buffer.from(a.body, 'base64').toString('utf8'))))) });
    visit(suite.suites ?? []);
  }
}
visit(browser.suites);
const bundle = await readFile('dist/runtime-web.min.js');
const report = { workPackage, checkedAtUtc: new Date().toISOString(), host: { os: process.platform, arch: process.arch }, bundleSha256: createHash('sha256').update(bundle).digest('hex'), allPassed: results.every((r) => r.exitCode === 0), results, unitTests: { passed: unit.numPassedTests, failed: unit.numFailedTests }, browser: { stats: browser.stats, cases: browserCases }, notRun: ['Remote GitHub CI', 'Human listening/physical soundcard quality approval', 'Firefox/Safari/Android/iOS physical devices', 'Later work-package production gates', 'M0 owner approval'] };
await mkdir(`reports/${workPackage}`, { recursive: true });
await writeFile(`reports/${workPackage}/validation.json`, JSON.stringify(report, null, 2) + '\n');
if (!report.allPassed) process.exitCode = 1;
