import { build } from 'esbuild';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, sep, extname } from 'node:path';
import { buildDemo } from './build-demo.mjs';

const root = resolve('.tools/browser-harness');
await mkdir(resolve(root, 'fixtures'), { recursive: true });
await build({ entryPoints: ['tests/browser/main.ts'], outfile: resolve(root, 'main.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await build({ entryPoints: ['tests/browser/audio-probe.ts'], outfile: resolve(root, 'audio-probe.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await build({ entryPoints: ['tests/browser/spatial-probe.ts'], outfile: resolve(root, 'spatial-probe.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await build({ entryPoints: ['tests/browser/media-probe.ts'], outfile: resolve(root, 'media-probe.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await build({ entryPoints: ['tests/browser/pack-probe.ts'], outfile: resolve(root, 'pack-probe.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await build({ entryPoints: ['tests/browser/standard-probe.ts'], outfile: resolve(root, 'standard-probe.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await copyFile('tests/browser/index.html', resolve(root, 'index.html'));
await build({ entryPoints: ['tests/browser/standard-media-probe.ts'], outfile: resolve(root, 'standard-media-probe.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await copyFile('tests/fixtures/manifest.valid.json', resolve(root, 'fixtures/manifest.json'));
await copyFile('packages/contracts/schema/protocol.schema.json', resolve(root, 'fixtures/schema.json'));
await buildDemo();
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wav': 'audio/wav', '.opus': 'audio/ogg; codecs=opus' };
const server = createServer(async (request, response) => {
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405).end(); return; }
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    const selectedRoot = path.startsWith('/pack/') ? resolve('.tools/stress-pack') : path.startsWith('/media/') ? resolve('.tools/media-browser') : path.startsWith('/m0/') ? resolve('.tools/m0-site') : root;
    const relativePath = path.startsWith('/pack/') ? path.slice(5) : path.startsWith('/media/') ? path.slice(6) : path.startsWith('/m0/') ? path.slice(3) : path;
    const file = resolve(selectedRoot, '.' + decodeURIComponent(relativePath.endsWith('/') ? relativePath + 'index.html' : relativePath));
    if (!file.startsWith(selectedRoot + sep)) { response.writeHead(403).end(); return; }
    const bytes = await readFile(file);
    response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch { response.writeHead(404).end('Not found'); }
});
const port = Number(process.env.AUDIVREN_HARNESS_PORT ?? 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid loopback test port');
server.listen(port, '127.0.0.1', () => console.log(`M0 harness ready on loopback port ${port}.`));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
