import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
const root = resolve('.tools/m0-site');
await readFile(resolve(root, 'version.json'));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wav': 'audio/wav', '.opus': 'audio/ogg; codecs=opus', '.txt': 'text/plain; charset=utf-8' };
const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path.split('/').some((p) => p.startsWith('.') || p === '_headers') || path.includes('\\')) { response.writeHead(404).end(); return; }
    let file = resolve(root, '.' + path); if (file !== root && !file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    if (path.endsWith('/')) file = resolve(file, 'index.html');
    else { try { if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html'); } catch { if (!extname(file)) file += '.html'; } }
    const data = await readFile(file); const immutable = /[a-f0-9]{64}\.opus$/.test(file);
    response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff' }); response.end(request.method === 'HEAD' ? undefined : data);
  } catch { const data = await readFile(resolve(root, '404.html')); response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': data.length }).end(request.method === 'HEAD' ? undefined : data); }
});
const port = Number(process.env.AUDIVREN_PREVIEW_PORT ?? 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid preview port');
server.listen(port, '127.0.0.1', () => console.log(`M0 ready: http://127.0.0.1:${port}/ · Range requests intentionally return full 200`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
