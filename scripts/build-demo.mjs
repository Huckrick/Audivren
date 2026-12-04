import { build } from 'esbuild';
import { mkdir, copyFile, cp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
export async function buildDemo(output = '.tools/m0-site') {
  if (!resolve(output).startsWith(resolve('.tools') + '/')) throw new Error('Demo output must be inside the ignored project .tools directory');
  await rm(output, { recursive: true, force: true });
  await mkdir(resolve(output, 'audio'), { recursive: true });
  await mkdir(resolve(output, 'three'), { recursive: true });
  await build({ entryPoints: ['examples/html5/main.ts'], outfile: resolve(output, 'app.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
  await copyFile('examples/html5/index.html', resolve(output, 'index.html'));
  const scene = await build({ entryPoints: ['examples/three/main.js'], outfile: resolve(output, 'three/app.js'), tsconfig: 'tsconfig.tests.json', bundle: true, minify: true, metafile: true, format: 'esm', platform: 'browser', target: 'es2022' });
  await copyFile('examples/three/index.html', resolve(output, 'three/index.html'));
  await copyFile('node_modules/three/LICENSE', resolve(output, 'three/THREE-LICENSE.txt'));
  await cp('.tools/media-browser', resolve(output, 'qc'), { recursive: true });
  await copyFile('examples/qc/index.html', resolve(output, 'qc/index.html'));
  await copyFile('reports/WP03/golden-qc.json', resolve(output, 'qc/report.json'));
  await build({ entryPoints: ['examples/qc/main.ts'], outfile: resolve(output, 'qc/app.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
  await cp('.tools/stress-site', resolve(output, 'stress'), { recursive: true });
  await copyFile('examples/stress/index.html', resolve(output, 'stress/index.html'));
  await build({ entryPoints: ['examples/stress/main.ts'], outfile: resolve(output, 'stress/app.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
  await cp('.tools/music-site', resolve(output, 'music'), { recursive: true });
  await copyFile('examples/music/index.html', resolve(output, 'music/index.html'));
  await build({ entryPoints: ['examples/music/main.ts'], outfile: resolve(output, 'music/app.js'), tsconfig: 'tsconfig.tests.json', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
  await writeFile(resolve(output, '404.html'), '<!doctype html><meta charset="utf-8"><title>资源不存在</title><h1>404 · 资源不存在</h1><p>部署版本可能已更新，请重新打开验证台。</p>');
  console.log(`three example: ${Object.values(scene.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0)} JS bytes (host renderer included, separate from SDK).`);
  for (const file of ['tone.wav', 'stereo.wav', 'loop.wav', 'sources.json']) await copyFile(`tests/audio-golden/${file}`, resolve(output, 'audio', file));
}
if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) await buildDemo(process.argv[2]);
