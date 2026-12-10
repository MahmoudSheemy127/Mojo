import { test, expect } from '@playwright/test';

// These scenarios deliberately intercept REST calls: browser UI evidence, not G4.
test.describe('Password reset UI (mocked API)', () => {
  test('email link opens the public route, validates, submits, and returns to login', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let requests = 0;
    await page.route('**/api/auth/password-reset/confirm', async (route) => {
      requests++;
      expect(route.request().postDataJSON()).toEqual({
        token: 'email-token',
        newPassword: 'new-password123',
      });
      await route.fulfill({ status: 204 });
    });
    await page.goto('/reset-password?token=email-token');
    await expect(page.getByRole('heading', { name: /choose a new password/i })).toBeVisible();
    await expect(page.getByLabel(/^new password$/i)).toBeFocused();
    await page.getByRole('button', { name: /^reset password$/i }).click();
    await expect(page.getByRole('alert').filter({ hasText: /at least 8/i })).toBeVisible();
    expect(requests).toBe(0);
    await page.getByLabel(/^new password$/i).fill('new-password123');
    await page.getByLabel(/^confirm password$/i).fill('new-password123');
    await page.getByLabel(/^confirm password$/i).press('Enter');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('status')).toContainText('Your password has been reset');
    expect(requests).toBe(1);
    expect(errors).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test('missing or expired links offer a new email request', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/reset-password');
    await expect(page.getByRole('alert')).toContainText('invalid or has expired');
    await expect(page.getByLabel(/^new password$/i)).toHaveCount(0);
    await page.route('**/api/auth/password-reset/confirm', (route) =>
      route.fulfill({
        status: 410,
        json: { error: { code: 'RESET_TOKEN_INVALID' } },
      }),
    );
    await page.goto('/reset-password?token=used');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.getByLabel(/^new password$/i).fill('new-password123');
    await page.getByLabel(/^confirm password$/i).fill('new-password123');
    await page.getByRole('button', { name: /^reset password$/i }).click();
    await expect(page.getByRole('alert')).toContainText('invalid or has expired');
    await page.getByRole('link', { name: /request a new/i }).click();
    await expect(page.getByLabel(/^email$/i)).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.route('**/api/auth/password-reset/request', async (route) => {
      expect(route.request().postDataJSON()).toEqual({ email: 'unknown@example.com' });
      await route.fulfill({
        status: 202,
        json: { message: 'If that email is registered, a reset link has been sent.' },
      });
    });
    await page.getByLabel(/^email$/i).fill('unknown@example.com');
    await page.getByLabel(/^email$/i).press('Enter');
    await expect(page.getByRole('status')).toContainText('If that email is registered');
    await page.getByRole('button', { name: /back to log in/i }).click();
    await expect(page.getByRole('button', { name: /forgot password/i })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test('email request disables controls and prevents duplicate submissions while pending', async ({
    page,
  }) => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requests = 0;
    await page.route('**/api/auth/password-reset/request', async (route) => {
      requests++;
      await pending;
      await route.fulfill({
        status: 202,
        json: { message: 'If that email is registered, a reset link has been sent.' },
      });
    });
    await page.goto('/login');
    await page.getByRole('button', { name: /forgot password/i }).click();
    await page.getByLabel(/^email$/i).fill('unknown@example.com');
    await page.getByLabel(/^email$/i).press('Enter');
    await expect(page.getByRole('button', { name: /send reset link/i })).toBeDisabled();
    await expect(page.getByLabel(/^email$/i)).toBeDisabled();
    await page.keyboard.press('Enter');
    expect(requests).toBe(1);
    release();
    await expect(page.getByRole('status')).toContainText('If that email is registered');
  });

  test('rate limit preserves input and a retry can succeed', async ({ page }) => {
    let attempts = 0;
    await page.route('**/api/auth/password-reset/confirm', async (route) => {
      attempts++;
      await route.fulfill(
        attempts === 1
          ? { status: 429, json: { error: { code: 'RATE_LIMITED' } } }
          : { status: 204 },
      );
    });
    await page.goto('/reset-password?token=valid');
    await page.getByLabel(/^new password$/i).fill('new-password123');
    await page.getByLabel(/^confirm password$/i).fill('new-password123');
    await page.getByRole('button', { name: /^reset password$/i }).click();
    await expect(page.getByRole('alert')).toContainText('Too many attempts');
    await expect(page.getByLabel(/^new password$/i)).toHaveValue('new-password123');
    await page.getByLabel(/^confirm password$/i).press('Enter');
    await expect(page).toHaveURL(/\/login$/);
  });
});
