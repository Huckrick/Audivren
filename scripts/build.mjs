import { build } from 'esbuild';
import { mkdir, writeFile, rm, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { checkBoundaries } from './check-boundaries.mjs';
import { entries } from './entries.mjs';

await checkBoundaries();
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await copyFile('LICENSE', 'dist/LICENSE');
await copyFile('docs/third-party/RUNTIME_NOTICES.txt', 'dist/RUNTIME_NOTICES.txt');
for (const [name, entry] of entries) {
  for (const minify of [false, true]) {
    const suffix = minify ? '.min' : '';
    const result = await build({ entryPoints: [entry], outfile: `dist/${name}${suffix}.js`, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify, metafile: true, sourcemap: false });
    if (Object.values(result.metafile.outputs).some((o) => o.imports.some((i) => i.external))) throw new Error('Unexpected external production import');
    if (Object.keys(result.metafile.inputs).some((p) => !p.startsWith('packages/'))) throw new Error('Non-production source entered bundle');
    await writeFile(`dist/${name}${suffix}.meta.json`, JSON.stringify(result.metafile, null, 2) + '\n');
  }
}
for (const config of ['packages/runtime-web/tsconfig.json', 'packages/adapter-three/tsconfig.json']) {
  const declarations = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', config, '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--outDir', 'dist/types'], { stdio: 'inherit' });
  if (declarations.status !== 0) process.exit(declarations.status ?? 1);
}
console.log('Built ESM/declarations and verified complete production input graphs.');
