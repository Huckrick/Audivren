import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { inspectSource, checkBoundaries } from '../../scripts/check-boundaries.mjs';
it('checks all production sources', async () => { await expect(checkBoundaries()).resolves.toBeUndefined(); });
it.each([
  'fetch("x")', 'globalThis.setTimeout(() => {}, 1)', 'import x from "node:fs"',
  'export * from "../../tests/support/mock-backend"', 'const x = import("react")',
])('rejects forbidden host/import access: %s', (source) => {
  expect(inspectSource(source, resolve('packages/runtime-core/src/probe.ts'), resolve('packages/runtime-core')).length).toBeGreaterThan(0);
});
