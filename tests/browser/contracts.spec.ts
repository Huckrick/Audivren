import { expect, test } from '@playwright/test';
test('WP00 browser module/schema/lifecycle harness', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'WP00 契约验证' })).toBeVisible();
  await page.getByRole('button', { name: '运行基础验证' }).press('Enter');
  await expect(page.locator('#status')).toContainText('PASS');
  await page.getByRole('button', { name: '运行基础验证' }).press('Enter');
  await expect(page.locator('#status')).toContainText('PASS'); expect(errors).toEqual([]);
});
test('missing assets stay 404 and fixtures work without Service Worker or Range', async ({ request }) => {
  expect((await request.get('/fixtures/missing.json')).status()).toBe(404);
  const response = await request.get('/fixtures/manifest.json', { headers: { Range: 'bytes=0-9' } });
  expect(response.status()).toBe(200); expect(response.headers()['content-range']).toBeUndefined();
  expect(response.headers()['content-type']).toContain('application/json'); expect((await response.json()).buildId).toBe('fixture-001');
});
