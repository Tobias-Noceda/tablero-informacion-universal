import { expect, test } from '@playwright/test';

import { account, boards, cards, signIn, t } from './support/stack';

test('keeps the theme picked over the system one', async ({ page }) => {
	const ana = await account('ana');
	await page.emulateMedia({ colorScheme: 'light' });
	await signIn(page, ana);
	await page.goto('/');

	await page.getByRole('button', { name: t('header.menu') }).click();
	await page.getByRole('switch', { name: t('user_info.theme.title') }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('shows a board to look at, without editing tools', async ({ page }) => {
		const ana = await account('ana');
		const board = await boards.create(ana, 'Pocket');
		await cards.note(ana, board.id, 'Read me anywhere');
		await signIn(page, ana);
		await page.goto(`/boards/${board.id}`);

		const node = page.locator('.svelte-flow__node', { hasText: 'Read me anywhere' });
		await expect(node).toBeVisible();
		await expect(node).not.toHaveClass(/draggable/);
		await expect(page.getByRole('button', { name: t('nodes.title') })).toHaveCount(0);

		await node.click();
		await expect(page.getByRole('button', { name: t('node_detail.delete') })).toBeVisible();
		await expect(page.getByRole('button', { name: t('node_detail.edit') })).toHaveCount(0);
		await expect(page.getByRole('toolbar')).toHaveCount(0);
	});
});

test('lists the plans without signing in', async ({ page }) => {
	await page.goto('/pricing');
	for (const plan of ['free', 'pro', 'max'])
		await expect(
			page.getByRole('heading', { name: t(`billing.plan.${plan}`), exact: true })
		).toBeVisible();
});
