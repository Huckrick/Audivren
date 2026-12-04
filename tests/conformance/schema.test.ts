import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { AuthoringProject, RuntimeBank, RuntimeManifest } from '@audivren/contracts';

const schema = JSON.parse(readFileSync('packages/contracts/schema/protocol.schema.json', 'utf8')) as object;
const ajv = new Ajv({ allErrors: true, strict: true, strictNumbers: true }); addFormats(ajv); ajv.addSchema(schema);
const roots = { project: 'AuthoringProject', manifest: 'RuntimeManifest', bank: 'RuntimeBank' } as const;
const validator = (kind: keyof typeof roots) => {
  const fn = ajv.getSchema(`https://schemas.astresonic.invalid/audio/protocol-v1#/definitions/${roots[kind]}`);
  if (!fn) throw new Error('Schema not registered'); return fn;
};
const load = (file: string): unknown => JSON.parse(readFileSync(`tests/fixtures/${file}`, 'utf8'));
describe('T01/T13 WP00 schema structure', () => {
  it.each(['project', 'manifest', 'bank'] as const)('accepts complete %s fixture', (kind) => {
    expect(validator(kind)(load(`${kind}.valid.json`))).toBe(true);
  });
  const cases = load('cases.json') as { name: string; file: string; kind: keyof typeof roots; expected: string | null; level: string }[];
  it.each(cases.filter((c) => c.level === 'schema'))('rejects malformed $name using same canonical schema', (c) => {
    expect(validator(c.kind)(load(c.file))).toBe(false);
  });
  it('accepts compatible extension fields', () => { expect(validator('project')(load('compatible-extension.json'))).toBe(true); });
  it('rejects nonfinite data before JSON serialization', () => {
    const value = load('project.valid.json') as AuthoringProject;
    value.assets[0]!.trimDb = NaN; expect(validator('project')(value)).toBe(false);
    value.assets[0]!.trimDb = Infinity; expect(validator('project')(value)).toBe(false);
  });
  it('exports generated public data types', () => {
    expectTypeOf<AuthoringProject>().toHaveProperty('registry');
    expectTypeOf<RuntimeManifest>().toHaveProperty('runtimeRange');
    expectTypeOf<RuntimeBank>().toHaveProperty('buildId');
  });
});
