import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { clientAddress, consent, t } from './support/stack';

test('signs in with Google and comes back to the page asked for', async ({ page }) => {
	await page.route('/api/**', (route) =>
		route.continue({ headers: { ...route.request().headers(), 'X-Forwarded-For': address } })
	);
	const address = clientAddress();
	const subject = randomUUID().slice(0, 8);

	await page.goto('/profile');
	await expect(page).toHaveURL(/\/login\?next=/);
	await page.getByRole('button', { name: t('auth.google') }).click();
	await consent(page, subject, {
		email: `e2e-google-${subject}@it.test`,
		email_verified: true,
		name: 'Gaby Google'
	});

	await expect(page).toHaveURL(/\/profile$/);
	await expect(page.getByRole('button', { name: t('header.menu') })).toContainText('Gaby Google');
	await expect(page.getByText(t('profile.identity_google'), { exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: t('profile.add_password') })).toBeVisible();
});

test('says so when the Google sign-in is cancelled', async ({ page }) => {
	await page.goto('/auth/google/callback?error=access_denied&state=x');
	await expect(page.getByRole('alert')).toHaveText(t('auth.error_google_denied'));
});
