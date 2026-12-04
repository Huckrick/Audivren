import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync('docs/SDK_QUICKSTART.md', 'utf8').match(/```ts\n([\s\S]*?)\n```/)?.[1];
if (!source) throw new Error('Missing SDK example');
const file = resolve('docs/quickstart-example.ts');
const config = ts.readConfigFile('tsconfig.tests.json', ts.sys.readFile);
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
const host = ts.createCompilerHost(options);
const original = host.getSourceFile.bind(host);
host.getSourceFile = (name, ...args) =>
  resolve(name) === file ? ts.createSourceFile(name, source, options.target, true) : original(name, ...args);
const program = ts.createProgram([file], options, host);
const errors = ts.getPreEmitDiagnostics(program);
if (errors.length)
  throw new Error(
    ts.formatDiagnosticsWithColorAndContext(errors, {
      getCanonicalFileName: (name) => name,
      getCurrentDirectory: process.cwd,
      getNewLine: () => '\n',
    }),
  );
console.log('SDK Quickstart TypeScript example passed strict consumer type checking.');
