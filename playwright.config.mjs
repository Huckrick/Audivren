import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', testMatch: '**/*.spec.ts', fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', headless: true, launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] }, trace: 'retain-on-failure' },
  reporter: [['list'], ['json', { outputFile: 'reports/local/playwright.json' }]],
  webServer: { command: 'node scripts/serve-harness.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 30000 },
});
