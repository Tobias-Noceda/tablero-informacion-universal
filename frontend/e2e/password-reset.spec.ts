import { expect, test } from '@playwright/test';

import { account, mailTo, PASSWORD, t } from './support/stack';

const NEW_PASSWORD = 'another e2e password 456';

test('resets a forgotten password with the mailed link, once', async ({ page }) => {
	const ana = await account('ana');
	await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ana.address });

	await page.goto('/login');
	await page.getByRole('link', { name: t('auth.forgot_link') }).click();
	await expect(page).toHaveURL(/\/forgot$/);
	await page.locator('input[name="email"]').fill(ana.email);
	await page.getByRole('button', { name: t('auth.forgot_send') }).click();
	await expect(page.getByText(t('auth.forgot_sent', { email: ana.email }))).toBeVisible();

	const link = `/reset?token=${(await mailTo(ana.email, 'reset')).token}`;
	const choose = async (password: string) => {
		await page.goto(link);
		await page.locator('input[name="password"]').fill(password);
		await page.locator('input[name="confirmation"]').fill(password);
		await page.getByRole('button', { name: t('auth.reset_save') }).click();
	};
	await choose(NEW_PASSWORD);
	await expect(page.getByRole('heading', { name: t('landing.title_personal') })).toBeVisible();

	await page.context().clearCookies();
	await choose('a third password 789');
	await expect(page.getByRole('alert')).toHaveText(t('auth.error_invalid_token'));

	const signInWith = async (password: string) => {
		await page.goto('/login');
		await page.locator('input[name="email"]').fill(ana.email);
		await page.locator('input[name="password"]').fill(password);
		await page.getByRole('button', { name: t('auth.login'), exact: true }).click();
	};
	await signInWith(PASSWORD);
	await expect(page.getByRole('alert')).toHaveText(t('auth.error_invalid_credentials'));
	await signInWith(NEW_PASSWORD);
	await expect(page.getByRole('heading', { name: t('landing.title_personal') })).toBeVisible();
});
