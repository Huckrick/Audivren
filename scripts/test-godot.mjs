import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { cargo, rustEnv } from './rust-env.mjs';

const temp = await mkdtemp(join(tmpdir(), 'audivren-godot-'));
try {
  const project = JSON.parse(await readFile('tests/fixtures/project.valid.json'));
  const source = await readFile('tests/audio-golden/loop.wav');
  await writeFile(join(temp, 'loop.wav'), source);
  for (const [index, asset] of project.assets.entries())
    Object.assign(asset, {
      path: 'loop.wav',
      sourceHash: createHash('sha256').update(source).digest('hex'),
      channels: 1,
      frames: 4800,
      sampleRateHz: 48000,
      loadPolicy: index ? 'on-demand' : 'resident',
      playbackMode: 'buffer',
      loop: null,
    });
  project.licenses = [
    {
      id: project.assets[0].licenseRef,
      name: 'Generated fixture',
      source: 'tests/audio-golden',
      rights: 'redistributable',
    },
  ];
  await writeFile(join(temp, 'project.json'), JSON.stringify(project));
  await writeFile(join(temp, 'options.json'), JSON.stringify({ codec: 'pcm' }));
  const cli = spawnSync(
    cargo,
    ['run', '--locked', '--offline', '-q', '-p', 'audivren-compiler', '--', temp, 'project.json', 'options.json'],
    { env: rustEnv, encoding: 'utf8' },
  );
  if (cli.status !== 0) throw new Error(cli.stderr);
  const root = join(temp, 'game'),
    audio = join(root, 'audio');
  await cp(join(temp, JSON.parse(cli.stdout).value.relativePath), audio, { recursive: true });
  const manifest = JSON.parse(await readFile(join(audio, 'manifest.json')));
  const common = manifest.banks.find((b) => b.name === 'common');
  manifest.banks.push({ id: 65530, name: 'broken', url: 'banks/broken.json', buildId: manifest.buildId });
  await writeFile(join(audio, 'manifest.json'), JSON.stringify(manifest));
  await writeFile(
    join(audio, 'banks/broken.json'),
    JSON.stringify({
      id: 65530,
      schemaVersion: 1,
      buildId: manifest.buildId,
      dependencies: [common.id, 65531],
      assets: [],
      events: [],
    }),
  );
  await cp('adapters/godot/addons', join(root, 'addons'), { recursive: true });
  await cp('tests/godot/runtime-smoke.gd', join(root, 'smoke.gd'));
  await writeFile(join(root, 'project.godot'), 'config_version=5\n[application]\nconfig/name="Audivren Smoke"\n');
  await mkdir('reports/local', { recursive: true });
  const engine =
    process.env.GODOT_BIN ??
    (process.platform === 'darwin' ? '/Applications/Godot.app/Contents/MacOS/Godot' : 'godot');
  const run = spawnSync(
    engine,
    [
      '--headless',
      '--audio-driver',
      'Dummy',
      '--path',
      root,
      '--log-file',
      resolve('reports/local/godot.log'),
      '--script',
      'res://smoke.gd',
    ],
    { encoding: 'utf8', timeout: 25000 },
  );
  const line = run.stdout?.split('\n').find((s) => s.startsWith('AUDIVREN_SMOKE '));
  if (run.status !== 0 || !line)
    throw new Error([run.error?.message, run.stdout, run.stderr].filter(Boolean).join('\n'));
  console.log(line);
} finally {
  await rm(temp, { recursive: true, force: true });
}
