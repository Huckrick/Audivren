import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { checkSite } from './static-site.mjs';
const base = new URL(process.argv.find((x) => x.startsWith('--url='))?.slice(6) ?? 'http://127.0.0.1:4173/');
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
if ((!local && base.protocol !== 'https:') || base.username || base.password || base.search || base.hash || !base.pathname.endsWith('/')) throw new Error('Use a bare HTTPS site root or a loopback URL');
const artifact = await checkSite(), results = [];
function mimeMatches(path, type) {
  if (path.endsWith('.opus')) return /^audio\/(?:ogg|opus)(?:;|$)/i.test(type);
  if (path.endsWith('.wav')) return /^audio\/(?:wav|wave|x-wav)(?:;|$)/i.test(type);
  if (path.endsWith('.js')) return /^(?:text|application)\/javascript(?:;|$)/i.test(type);
  if (path.endsWith('.json')) return /^application\/json(?:;|$)/i.test(type);
  if (path.endsWith('.html')) return /^text\/html(?:;|$)/i.test(type);
  return !/^text\/html(?:;|$)/i.test(type);
}
const files = artifact.files.filter((f) => f.path !== '_headers'); let index = 0;
async function worker() {
  while (index < files.length) {
    const file = files[index++], media = /\.(opus|wav)$/.test(file.path);
    // Cloudflare canonical HTML URLs avoid its intentional .html redirects.
    const path = file.path.replace(/(?:^|\/)index\.html$/, '/').replace(/^\//, '').replace(/\.html$/, '');
    try {
      const response = await fetch(new URL(path, base), { redirect: 'error', headers: { 'Accept-Encoding': 'identity', ...(media ? { Range: 'bytes=0-31' } : {}) }, signal: AbortSignal.timeout(30000) });
      const type = response.headers.get('content-type') ?? ''; const hash = createHash('sha256'); let bytes = 0;
      if (!response.body) throw new Error('Missing response body');
      for await (const chunk of response.body) { bytes += chunk.length; if (bytes > file.bytes) throw new Error('Response exceeds local artifact size'); hash.update(chunk); }
      const digest = hash.digest('hex'); const passed = response.status === 200 && mimeMatches(file.path, type) && bytes === file.bytes && digest === file.sha256 && (!media || !response.headers.has('content-range'));
      results.push({ path: file.path, passed, status: response.status, mime: type, receivedBytes: bytes, sha256: digest, rangeRequested: media, contentRange: response.headers.get('content-range'), acceptRanges: response.headers.get('accept-ranges') });
    } catch (e) { results.push({ path: file.path, passed: false, error: String(e) }); }
  }
}
await Promise.all(Array.from({ length: 4 }, worker)); results.sort((a, b) => a.path.localeCompare(b.path));
const missing = await fetch(new URL(`missing-${artifact.buildId}.opus`, base), { redirect: 'error' });
const versionResponse = await fetch(new URL('version.json', base), { cache: 'no-store', redirect: 'error' });
const version = await versionResponse.json();
const report = { scope: local ? 'local complete 200-only artifact' : 'actual remote complete static deployment', baseUrl: base.href, checkedAt: new Date().toISOString(), buildId: artifact.buildId, versionMatches: version.buildId === artifact.buildId, missingAssetStatus: missing.status, allPassed: results.every((r) => r.passed) && missing.status === 404 && version.buildId === artifact.buildId, totalCompleteGetBytes: results.reduce((n, r) => n + (r.receivedBytes ?? 0), 0), results, dynamicWorkerRequired: false, physicalDevicePlayback: 'NOT RUN', listeningApproval: 'PENDING OWNER' };
await missing.body?.cancel();
const stage = JSON.parse(await readFile('config/development-stage.json', 'utf8'));
const file = `reports/${stage.workPackage}/${local ? 'local' : 'cloudflare'}-static-verification.json`; await writeFile(file, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ report: file, passed: report.allPassed, files: results.length, bytes: report.totalCompleteGetBytes, failed: results.filter((r) => !r.passed) })); if (!report.allPassed) process.exitCode = 1;
// Keep the version receipt tied to the artifact, never silently accept an old deployment.
await readFile('.tools/m0-site/version.json');
