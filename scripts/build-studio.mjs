import { build } from 'esbuild';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { root } from './rust-env.mjs';

const studioDist = resolve(root, 'apps/studio-ui/dist');
const exportDist = resolve(root, '.tools/studio-export');
const release = process.argv.includes('--release');
const fontSources = resolve(root, 'apps/studio-ui/fonts');
const fontCache = resolve(root, '.tools/studio-fonts');
const fontDist = resolve(studioDist, 'fonts');
const fontLock = JSON.parse(await readFile(resolve(fontSources, 'sources.json'), 'utf8'));
const fonts = fontLock.families.flatMap((family) => family.files);

async function matchesHash(directory, item) {
  try {
    const bytes = await readFile(resolve(directory, item.file));
    return createHash('sha256').update(bytes).digest('hex') === item.sha256;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

if (!(await Promise.all(fonts.map((font) => matchesHash(fontCache, font)))).every(Boolean)) {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  try {
    await promisify(execFile)(python, [resolve(root, 'scripts/prepare-studio-fonts.py')]);
  } catch (error) {
    throw new Error('Could not prepare the locked MiSans fonts. See the Studio build instructions.', { cause: error });
  }
}
if (!(await matchesHash(fontSources, fontLock.agreement))) {
  throw new Error('The MiSans license PDF differs from the locked original.');
}

await mkdir(studioDist, { recursive: true });
await mkdir(exportDist, { recursive: true });
await mkdir(fontDist, { recursive: true });
if (release) await rm(resolve(studioDist, 'app.js.map'), { force: true });

await Promise.all([
  build({
    entryPoints: [resolve(root, 'apps/studio-ui/src/main.tsx')],
    outfile: resolve(studioDist, 'app.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    sourcemap: !release,
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
  copyFile(resolve(root, 'apps/studio-ui/index.html'), resolve(studioDist, 'index.html')),
  copyFile(resolve(root, 'apps/studio-ui/src/style.css'), resolve(studioDist, 'style.css')),
  copyFile(resolve(fontSources, 'MiSans-Copyright.txt'), resolve(fontDist, 'MiSans-Copyright.txt')),
  copyFile(resolve(fontSources, fontLock.agreement.file), resolve(fontDist, fontLock.agreement.file)),
  ...fonts.map(({ file }) => copyFile(resolve(fontCache, file), resolve(fontDist, file))),
  copyFile(resolve(root, 'assets/brand/audivren-favicon.svg'), resolve(studioDist, 'favicon.svg')),
  build({
    entryPoints: [resolve(root, 'apps/studio-ui/export/app.ts')],
    outfile: resolve(exportDist, 'app.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
  }),
  copyFile(resolve(root, 'apps/studio-ui/export/index.html'), resolve(exportDist, 'index.html')),
  copyFile(resolve(root, 'apps/studio-ui/export/style.css'), resolve(exportDist, 'style.css')),
  copyFile(resolve(root, 'assets/brand/audivren-favicon.svg'), resolve(exportDist, 'favicon.svg')),
]);

console.log('Built Studio UI (apps/studio-ui/dist) and static three.js export template (.tools/studio-export).');
