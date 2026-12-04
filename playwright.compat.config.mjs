import { defineConfig } from '@playwright/test';
import base from './playwright.config.mjs';
export default defineConfig({
  ...base, workers: 1,
  testMatch: ['buffer.spec.ts', 'media.spec.ts', 'spatial.spec.ts', 'pack.spec.ts', 'music.spec.ts', 'standard.spec.ts', 'standard-media.spec.ts'],
  reporter: [['list'], ['json', { outputFile: 'reports/local/playwright-compat.json' }]],
  projects: [
    { name: 'Firefox desktop automation', use: { ...base.use, browserName: 'firefox', launchOptions: { firefoxUserPrefs: { 'media.autoplay.default': 1, 'media.autoplay.block-webaudio': true } } } },
    { name: 'WebKit desktop automation (not Safari/iOS)', use: { ...base.use, browserName: 'webkit', launchOptions: { args: [] } } },
  ],
});
