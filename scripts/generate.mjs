import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { compile } from 'json-schema-to-typescript';
import { cargo, root, rustEnv } from './rust-env.mjs';
import { rootSchema } from './schema-root.mjs';

const check = process.argv.includes('--check');
const base = check ? resolve(root, '.tools/generated-check') : root;
const schema = JSON.parse(await readFile(resolve(root, 'packages/contracts/schema/protocol.schema.json'), 'utf8'));
const tsDir = resolve(base, 'packages/contracts/src/generated');
const rustDir = resolve(base, 'crates/project/src/generated');
const schemaDir = resolve(root, '.tools/schema-input');
await mkdir(tsDir, { recursive: true });
await mkdir(rustDir, { recursive: true });
await mkdir(schemaDir, { recursive: true });
for (const [file, name] of [['project', 'AuthoringProject'], ['manifest', 'RuntimeManifest'], ['bank', 'RuntimeBank']]) {
  const target = rootSchema(schema, name);
  await writeFile(resolve(schemaDir, `${file}.json`), JSON.stringify(target));
  const result = await compile(target, name, { bannerComment: '// Generated from protocol.schema.json; do not edit.', unknownAny: true, style: { singleQuote: true } });
  await writeFile(resolve(tsDir, `${file}.ts`), result);
}
const result = spawnSync(cargo, ['run', '--locked', '-q', '-p', 'schema-codegen', '--', rustDir, schemaDir], { cwd: root, env: rustEnv, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
if (check) {
  for (const dir of ['packages/contracts/src/generated', 'crates/project/src/generated']) {
    const names = (await readdir(resolve(root, dir))).sort();
    const generated = (await readdir(resolve(base, dir))).sort();
    if (JSON.stringify(names) !== JSON.stringify(generated)) throw new Error(`Generated file set differs: ${dir}`);
    for (const file of names) {
      if (!Buffer.from(await readFile(resolve(root, dir, file))).equals(await readFile(resolve(base, dir, file)))) throw new Error(`Generated drift: ${dir}/${file}`);
    }
  }
  await rm(base, { recursive: true });
}
console.log(check ? 'Generated TS/Rust files are current.' : 'Generated TS/Rust files.');
