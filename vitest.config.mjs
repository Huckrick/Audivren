import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const {compilerOptions:{paths}} = JSON.parse(readFileSync(new URL('./tsconfig.base.json',import.meta.url)));
export default defineConfig({
  resolve: { alias: Object.entries(paths).map(([find, [target]]) => ({
    find: new RegExp('^' + find + '$'), replacement: fileURLToPath(new URL(target, import.meta.url)),
  })) },
  test: { environment: 'node', include: ['tests/conformance/**/*.test.ts', 'tests/conformance/**/*.test.mjs'], reporters: ['default', 'json'], outputFile: { json: 'reports/local/vitest.json' } },
});
