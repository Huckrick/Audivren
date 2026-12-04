import ts from 'typescript';
import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export function inspectSource(source, file, packageRoot) {
  const errors = [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const portable = packageRoot.endsWith('runtime-core') || packageRoot.endsWith('contracts');
  const forbidden = new Set(portable ? ['window', 'document', 'navigator', 'fetch', 'AudioContext', 'Buffer', 'process', 'global', 'globalThis', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame', 'require'] : ['Buffer', 'process', 'global', 'require']);
  const graph = { contracts: [], 'runtime-core': ['contracts'], 'backend-web': ['contracts'], 'host-web': ['contracts'], 'runtime-web': ['contracts', 'runtime-core', 'backend-web', 'host-web'], 'adapter-three': ['contracts', 'runtime-web'] };
  const name = packageRoot.split(/[\\/]/).at(-1);
  function visit(node) {
    if (ts.isIdentifier(node) && forbidden.has(node.text)) errors.push(`Forbidden host identifier: ${node.text}`);
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const target = node.moduleSpecifier.text;
      if (target.startsWith('.')) {
        const rel = relative(packageRoot, resolve(dirname(file), target));
        if (rel.startsWith('..') || rel.startsWith('/')) errors.push(`Import escapes package: ${target}`);
      } else if (!(graph[name] ?? []).some((n) => target === `@audivren/${n}` || ['spatial', 'media', 'managed', 'music', 'filters', 'standard', 'standard-spatial', 'standard-media', 'standard-spatial-media'].some((entry) => target === `@audivren/${n}/${entry}`))) errors.push(`Forbidden dependency: ${target}`);
    }
    if (ts.isImportEqualsDeclaration(node) || (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)) errors.push('Dynamic/require import is not allowed in WP00 Core');
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return errors;
}
async function files(dir) {
  const output = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) output.push(...await files(path));
    else if (entry.name.endsWith('.ts')) output.push(path);
  }
  return output;
}
export async function checkBoundaries() {
  const graph = { contracts: [], 'runtime-core': ['@audivren/contracts'], 'backend-web': ['@audivren/contracts'], 'host-web': ['@audivren/contracts'], 'runtime-web': ['@audivren/contracts', '@audivren/runtime-core', '@audivren/backend-web', '@audivren/host-web'], 'adapter-three': ['@audivren/contracts', '@audivren/runtime-web'] };
  for (const [name, allowed] of Object.entries(graph)) {
    const root = resolve(`packages/${name}`);
    const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
    if (Object.keys(manifest.dependencies ?? {}).some((x) => !allowed.includes(x))) throw new Error(`Dependency boundary violated: ${name}`);
    const config = JSON.parse(await readFile('tsconfig.base.json', 'utf8'));
    if (config.compilerOptions.lib.some((x) => /dom/i.test(x)) || config.compilerOptions.types.length) throw new Error('Core tsconfig imports host types');
    for (const file of await files(resolve(root, 'src'))) {
      const errors = inspectSource(await readFile(file, 'utf8'), file, root);
      if (errors.length) throw new Error(`${relative('.', file)}: ${errors.join('; ')}`);
    }
  }
  console.log('Production package graph and portable Core/contracts boundaries passed.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await checkBoundaries();
