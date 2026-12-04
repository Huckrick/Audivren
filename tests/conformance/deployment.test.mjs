import { test, expect } from 'vitest';
import { checkLimits } from '../../scripts/static-site.mjs';
test('T19 exact 25MiB and 20000 file limits; one byte/file over rejects the entire site', () => {
  const file = { path: 'non-audio.bin', bytes: 26214400 };
  expect(checkLimits([file]).passed).toBe(true);
  expect(checkLimits([{ ...file, bytes: file.bytes + 1 }]).oversizeFiles).toHaveLength(1);
  const files = Array.from({ length: 20000 }, (_, i) => ({ path: `page-${i}.html`, bytes: i === 19999 ? 26214400 : 1 }));
  expect(checkLimits(files).passed).toBe(true); expect(checkLimits([...files, { path: 'extra.js', bytes: 1 }]).fileCountExceeded).toBe(true);
  expect(checkLimits([...files, { path: 'extra.js', bytes: 26214401 }]).passed).toBe(false);
});
