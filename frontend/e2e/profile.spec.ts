import { expect, test } from '@playwright/test';

import { account, api, BASE_URL, mailTo, signIn, t } from './support/stack';

test('changes the name and the language mails arrive in', async ({ page }) => {
	const ana = await account('ana');
	await signIn(page, ana);
	await page.goto('/profile');

	await page.locator('input[name="name"]').fill('Ana Renamed');
	await page.getByRole('button', { name: t('profile.save'), exact: true }).click();
	await expect(page.getByText(t('profile.saved'), { exact: true })).toBeVisible();

	await page.getByRole('button', { name: t('user_info.language.es') }).click();
	await expect
		.poll(async () => (await api('GET', `/users/${ana.id}`, undefined, ana.token)).locale)
		.toBe('es');

	await page.reload();
	await expect(page.getByRole('button', { name: t('header.menu') })).toContainText('Ana Renamed');

	await api('POST', '/auth/password/forgot', { email: ana.email }, undefined, ana.address);
	expect((await mailTo(ana.email, 'reset')).text).toContain('contraseña');
});

// The token is shown once, works until it is revoked, and only reaches what
// tokens are allowed to.
test('creates an access token and revokes it', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const reach = async (token: string, route: string) =>
		(await fetch(`${BASE_URL}/api/v1${route}`, { headers: { Authorization: `Bearer ${token}` } }))
			.status;

	await signIn(page, ana);
	await page.goto('/profile');
	await page.getByLabel(t('profile.tokens.name')).fill('My laptop');
	await page.getByRole('button', { name: t('profile.tokens.create') }).click();

	const shown = page.locator('textarea').first();
	await expect(shown).toHaveValue(/^tiu_pat_/);
	const token = await shown.inputValue();
	expect(await reach(token, '/boards')).toBe(200);
	expect(await reach(token, `/users/${ana.id}/tokens`)).toBe(403);

	await page.getByRole('button', { name: t('profile.tokens.done') }).click();
	await page.reload();
	const row = page.getByRole('listitem').filter({ hasText: 'My laptop' });
	await expect(row).toBeVisible();
	expect(await page.content()).not.toContain(token);

	page.on('dialog', (dialog) => dialog.accept());
	await row.getByRole('button', { name: t('profile.tokens.revoke') }).click();
	await expect(row).toHaveCount(0);
	expect(await reach(token, '/boards')).toBe(401);
});

test('keeps access tokens to the paid plans', async ({ page }) => {
	const ana = await account('ana');
	await signIn(page, ana);
	await page.goto('/profile');

	await expect(page.getByText(t('billing.hint.tokens'))).toBeVisible();
	await expect(page.getByRole('button', { name: t('profile.tokens.create') })).toHaveCount(0);
});
