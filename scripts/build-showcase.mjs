import { build } from 'esbuild';
import { copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { cargo, rustEnv } from './rust-env.mjs';

// The default site is generated output. Keep a usable copy until the new build is ready.
export async function buildShowcase(output = '.tools/showcase-site') {
  if (resolve(output) !== resolve('.tools/showcase-site')) return writeShowcase(output);
  await mkdir('.tools', { recursive: true });
  const staging = await mkdtemp(resolve('.tools/showcase-publish-'));
  const next = resolve(staging, 'next'),
    previous = resolve(staging, 'previous');
  let keepPrevious = false;
  try {
    await writeShowcase(next);
    try {
      await rename(output, previous);
      keepPrevious = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      await rename(next, output);
    } catch (error) {
      if (keepPrevious) {
        await rename(previous, output);
        keepPrevious = false;
      }
      throw error;
    }
    keepPrevious = false;
    console.log('Published ' + output);
  } finally {
    if (!keepPrevious) await rm(staging, { recursive: true, force: true });
  }
}

async function writeShowcase(output) {
  await mkdir('.tools', { recursive: true });
  const source = await mkdtemp(resolve('.tools/showcase-project-'));
  try {
    await mkdir(resolve(source, 'audio'));
    for (const file of ['tone', 'stereo', 'loop'])
      await copyFile(`tests/audio-golden/${file}.wav`, resolve(source, `audio/${file}.wav`));
    await copyFile('examples/showcase/project.json', resolve(source, 'project.json'));
    await writeFile(resolve(source, 'options.json'), JSON.stringify({ codec: 'pcm' }));
    const result = spawnSync(
      cargo,
      ['run', '--locked', '--offline', '-q', '-p', 'audivren-compiler', '--', source, 'project.json', 'options.json'],
      { env: rustEnv, encoding: 'utf8' },
    );
    if (result.status !== 0) throw new Error(result.stderr || 'Showcase compilation failed');
    const compiled = resolve(source, JSON.parse(result.stdout).value.relativePath);
    await mkdir(output, { recursive: true });
    const manifest = JSON.parse(await readFile(resolve(compiled, 'manifest.json'), 'utf8'));
    for (const file of [
      'manifest.json',
      'LICENSE.txt',
      'THIRD_PARTY_NOTICES.txt',
      ...manifest.banks.map((b) => b.url),
      ...manifest.assets.map((a) => a.variants[0].url),
    ]) {
      await cp(resolve(compiled, file), resolve(output, file));
    }
  } finally {
    await rm(source, { recursive: true, force: true });
  }
  await copyFile('examples/showcase/index.html', resolve(output, 'index.html'));
  await copyFile('examples/showcase/style.css', resolve(output, 'style.css'));
  await copyFile('node_modules/three/LICENSE', resolve(output, 'THREE-LICENSE.txt'));

  const bundle = await build({
    entryPoints: ['examples/showcase/main.js'],
    outfile: resolve(output, 'app.js'),
    tsconfig: 'tsconfig.tests.json',
    bundle: true,
    minify: true,
    metafile: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
  });

  const jsBytes = Object.values(bundle.metafile.outputs).reduce((sum, item) => sum + item.bytes, 0);
  const manifestBytes = (await stat(resolve(output, 'manifest.json'))).size;
  console.log(
    `Showcase built -> ${output} (app.js: ${jsBytes} B incl. three.js, manifest.json: ${manifestBytes} B, 3 golden WAVs, 200-only static)`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  await buildShowcase(process.argv[2]);
}
