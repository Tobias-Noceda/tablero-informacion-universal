import { expect, test } from '@playwright/test';

import { account, api, boards, orgs, signIn, t } from './support/stack';

test('creates an organization, adds people and changes their role', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const beto = await account('beto');
	await signIn(page, ana);
	await page.goto('/orgs');
	await expect(page.getByText(t('orgs.none'))).toBeVisible();

	await page.getByLabel(t('orgs.name')).fill('Acme');
	await page.getByRole('button', { name: t('orgs.create') }).click();
	await expect(page).toHaveURL(/\/orgs\/[\w-]+$/);
	const id = page.url().split('/').pop()!;

	await page.getByLabel(t('orgs.name')).fill('Acme Labs');
	await page.getByRole('button', { name: t('orgs.save'), exact: true }).click();
	await expect.poll(async () => (await orgs.get(ana, id)).name).toBe('Acme Labs');

	await page.getByLabel(t('orgs.email')).fill('nobody@it.test');
	await page.getByRole('button', { name: t('orgs.add'), exact: true }).click();
	await expect(page.getByRole('alert')).toHaveText(t('orgs.error_user_not_found'));

	await page.getByLabel(t('orgs.email')).fill(beto.email);
	await page.getByRole('button', { name: t('orgs.add'), exact: true }).click();
	const row = page.getByRole('listitem').filter({ hasText: beto.email });
	await expect(row).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);

	// The last admin cannot leave until someone else is one.
	await page.getByRole('button', { name: t('orgs.leave') }).click();
	await expect(page.getByRole('alert')).toHaveText(t('orgs.error_last_admin'));

	await row.getByRole('button', { name: t('orgs.role_member') }).click();
	await row.getByRole('option', { name: t('orgs.role_admin') }).click();
	await expect
		.poll(async () => {
			const { members } = await orgs.get(ana, id);
			return members.find((m: { user: { id: string } }) => m.user.id === beto.id)?.role;
		})
		.toBe('admin');

	await row.getByRole('button', { name: t('orgs.remove') }).click();
	await expect(row).toHaveCount(0);
});

test('shows an organization board to its members, as viewers', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const beto = await account('beto');
	const org = await orgs.create(ana, 'Acme');
	await orgs.add(ana, org.id, beto.email, 'member');
	await boards.create(ana, 'Roadmap', org.id);

	await signIn(page, beto);
	await page.goto('/');
	await expect(page.getByRole('heading', { name: t('landing.title_personal') })).toBeVisible();
	await expect(page.getByRole('link', { name: /Roadmap/ })).toHaveCount(0);

	await page.getByRole('button', { name: t('orgs.personal'), exact: true }).click();
	await page.getByRole('option', { name: 'Acme' }).click();
	await expect(page).toHaveURL(new RegExp(`/organizations/${org.id}`));
	await page.getByRole('link', { name: /Roadmap/ }).click();

	await expect(page.locator('.svelte-flow')).toBeVisible();
	await expect(page.getByRole('button', { name: t('nodes.title') })).toHaveCount(0);
});

test('deletes an organization only once it has no boards', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const org = await orgs.create(ana, 'Short lived');
	const board = await boards.create(ana, 'Last one', org.id);
	await signIn(page, ana);
	await page.goto(`/orgs/${org.id}`);

	await page.getByRole('button', { name: t('orgs.delete') }).click();
	await expect(page.getByRole('alert')).toHaveText(t('orgs.error_org_not_empty'));

	await api('DELETE', `/boards/${board.id}`, undefined, ana.token);
	await page.getByRole('button', { name: t('orgs.delete') }).click();
	await expect(page).toHaveURL(/\/orgs$/);
	await expect(page.getByText(t('orgs.none'))).toBeVisible();
});

test('offers no organizations on the free plan', async ({ page }) => {
	const ana = await account('ana');
	await signIn(page, ana);
	await page.goto('/orgs');

	await expect(page.getByText(t('billing.hint.orgs_unavailable'))).toBeVisible();
	await expect(page.getByRole('button', { name: t('orgs.create') })).toHaveCount(0);
});
