import { expect, test } from '@playwright/test';

import { account, boards, cards, signIn, t } from './support/stack';

test('refreshes a card past the cache and deletes it', async ({ page }) => {
	const ana = await account('ana', 'max');
	const board = await boards.create(ana, 'Details');
	await cards.custom(ana, board.id, 'Count {{value}}', 'http://203.0.113.10:8080/value?delay=0');

	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	const node = page.locator('.svelte-flow__node', { hasText: /Count \d+/ });
	await node.click();
	await expect(page).toHaveURL(/\/nodes\/[\w-]+$/);

	// The source counts what it served: a cached answer keeps the number.
	const before = (await node.innerText()).trim();
	await page.reload();
	await expect(node).toHaveText(before);
	await page.getByRole('button', { name: t('node_detail.refresh') }).click();
	await expect(node).not.toHaveText(before);

	await page.getByRole('button', { name: t('node_detail.delete') }).click();
	await expect(node).toHaveCount(0);
	await expect.poll(async () => (await boards.get(ana, board.id)).postits ?? []).toHaveLength(0);
});

test('renames and deletes a board', async ({ page }) => {
	const ana = await account('ana');
	const board = await boards.create(ana, 'Draft');
	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);

	await page.getByRole('button', { name: t('board.title') }).click();
	await page.getByLabel(t('board.title_label')).fill('Final');
	await page.getByRole('button', { name: t('board.modify_title') }).click();
	await expect.poll(async () => (await boards.get(ana, board.id)).name).toBe('Final');

	await page.goto(`/boards/${board.id}`);
	await page.getByRole('button', { name: t('board.title') }).click();
	await page.getByRole('button', { name: t('board.delete') }).click();
	await expect(page.getByText(t('board.delete_confirm', { name: 'Final' }))).toBeVisible();
	await page
		.getByRole('button', { name: t('board.delete') })
		.last()
		.click();

	await expect(page.getByRole('heading', { name: t('landing.title_personal') })).toBeVisible();
	await expect(page.getByRole('link', { name: /Final/ })).toHaveCount(0);
});
