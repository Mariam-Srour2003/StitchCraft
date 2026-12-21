import { expect, test } from '@playwright/test';

import { mockApi, signInDirectly } from './support/mock-api';

/**
 * Arabic, end to end in a real browser: choosing العربية reloads the app
 * right to left, the shell speaks Arabic, nothing overflows sideways, and
 * switching back restores English.
 */
test('switches to Arabic, right to left, and back', async ({ page }) => {
  await mockApi(page);
  await signInDirectly(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('link', { name: 'Projects', exact: true })).toBeVisible();

  await page.getByTestId('language-switch').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('link', { name: 'المشاريع', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /أهلًا بعودتك/ })).toBeVisible();

  // Right to left: the brand sits at the right of the header, and the page doesn't scroll sideways.
  const brand = await page.getByRole('link', { name: 'Hobbygrid' }).boundingBox();
  const viewport = page.viewportSize()!;
  expect(brand!.x).toBeGreaterThan(viewport.width / 2);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  // Other translated screens, with the browser's Arabic locale for dates.
  await page.getByRole('link', { name: 'مخزوني', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'مخزوني', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'المشاريع', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'المشاريع', level: 1 })).toBeVisible();

  // The converter, in Arabic.
  await page.getByLabel('اسم المشروع الجديد').fill('مشروع');
  await page.getByRole('button', { name: 'أنشئ مشروعًا' }).click();
  await page.getByRole('button', { name: 'حوّل صورة' }).click();
  await expect(page).toHaveURL(/\/converter\/proj-\d+$/);
  await expect(page.getByText('ما الذي يجعل الصورة مناسبة للتطريز')).toBeVisible();

  // Settings and the shopping list, in Arabic.
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'الإعدادات', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'سرعتك' })).toBeVisible();
  await page.goto('/shopping');
  await expect(page.getByRole('heading', { name: 'قائمة المشتريات', level: 1 })).toBeVisible();
  await page.goto('/help');
  await expect(page.getByRole('heading', { name: 'المساعدة والدليل', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'أسئلة شائعة' })).toBeVisible();
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'أسقطنا غرزة' })).toBeVisible();

  await page.getByTestId('language-switch').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('link', { name: 'Projects', exact: true })).toBeVisible();
});
