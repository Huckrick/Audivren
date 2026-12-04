import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const input = process.argv[2] ?? 'reports/local/playwright-compat.json';
const output = process.argv[3] ?? 'reports/WP03A/compatibility.json';
const raw = JSON.parse(await readFile(input, 'utf8'));
const cases = [];
function visit(suites) { for (const s of suites) { for (const spec of s.specs ?? []) for (const t of spec.tests) cases.push({ name: spec.title, browserProject: t.projectName, status: t.status, durationMs: t.results.at(-1)?.duration, evidence: t.results.flatMap((r) => r.attachments.filter((a) => a.contentType === 'application/json' && a.body).map((a) => JSON.parse(Buffer.from(a.body, 'base64').toString('utf8')))), failures: t.results.flatMap((r) => r.errors.map((e) => (e.message ?? '').replaceAll(resolve('.'), '<repo>'))) }); visit(s.suites ?? []); } }
visit(raw.suites);
const report = { checkedAtUtc: new Date().toISOString(), scope: 'Firefox and Playwright WebKit desktop automation on this macOS host; WebKit is not Safari/iOS; no physical-device or human soundcard quality approval', stats: raw.stats, cases, physicalDevices: { androidChrome: 'NOT RUN', iOSSafari: 'NOT RUN', realSafariBrowser: 'NOT RUN' }, ownerLongRun: 'PENDING OWNER — one-hour automatic soak cancelled by explicit request' };
await mkdir(output.slice(0, output.lastIndexOf('/')), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(`Recorded ${cases.length} browser cases to ${output}.`);
