import { expect, test } from '@playwright/test';

import { account, boards, signIn, t } from './support/stack';

test('shares a board from its dialog, changes a role and removes someone', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const beto = await account('beto');
	const board = await boards.create(ana, 'Shared');
	const roleOfBeto = () =>
		boards.get(beto, board.id).then(
			(seen) => seen.role,
			() => 'none'
		);
	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	await page.getByRole('button', { name: t('members.share'), exact: true }).click();
	const dialog = page.getByRole('dialog');
	const add = async (email: string) => {
		await dialog.getByLabel(t('members.email')).fill(email);
		await dialog.getByRole('button', { name: t('members.add'), exact: true }).click();
	};

	await add('nobody@it.test');
	await expect(dialog.getByRole('alert')).toHaveText(t('members.error_user_not_found'));

	await dialog.getByRole('button', { name: t('members.role_viewer') }).click();
	await page.getByRole('option', { name: t('members.role_editor') }).click();
	await add(beto.email);
	const row = dialog.getByRole('listitem').filter({ hasText: beto.email });
	await expect(row.getByRole('combobox')).toHaveValue('editor');
	expect(await roleOfBeto()).toBe('editor');

	await row.getByRole('combobox').selectOption('viewer');
	await expect.poll(roleOfBeto).toBe('viewer');

	await row.getByRole('button', { name: t('members.remove') }).click();
	await expect(row).toHaveCount(0);
	expect(await roleOfBeto()).toBe('none');
});

test('lets a member leave the board', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const beto = await account('beto');
	const board = await boards.create(ana, 'Not for me');
	await boards.share(ana, board.id, beto.email, 'viewer');

	await signIn(page, beto);
	await page.goto(`/boards/${board.id}`);
	await page.getByRole('button', { name: t('members.share'), exact: true }).click();
	await page.getByRole('button', { name: t('members.leave') }).click();

	await expect(page.getByRole('heading', { name: t('landing.title_personal') })).toBeVisible();
	await expect(page.getByRole('link', { name: /Not for me/ })).toHaveCount(0);
});

test('shares read-only on the free plan', async ({ page }) => {
	const ana = await account('ana');
	const board = await boards.create(ana, 'Free');
	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	await page.getByRole('button', { name: t('members.share'), exact: true }).click();

	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText(t('billing.hint.read_only'))).toBeVisible();
	await expect(dialog.getByRole('button', { name: t('members.role_viewer') })).toHaveCount(0);
});
