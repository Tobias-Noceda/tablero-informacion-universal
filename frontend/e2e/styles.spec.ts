import { expect, test } from '@playwright/test';

import { account, boards, cards, signIn, t } from './support/stack';

test('styles a card from its toolbar and resizes it', async ({ page }) => {
	const ana = await account('ana');
	const board = await boards.create(ana, 'Looks');
	const card = await cards.note(ana, board.id, 'Dress me');
	await cards.move(ana, card.id, 200, 200);
	const stored = async () => (await boards.get(ana, board.id)).postits[0];

	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	const node = page.locator('.svelte-flow__node', { hasText: 'Dress me' });
	await node.click();
	const toolbar = page.getByRole('toolbar', { name: t('cards.toolbar') });
	const press = (group: string, name: string) =>
		toolbar
			.getByRole('group', { name: t(group), exact: true })
			.getByRole('button', { name: t(name), exact: true })
			.click();

	await press('cards.fill', 'strands.color_green');
	await press('cards.border', 'cards.border_dashed');
	await press('cards.border', 'cards.border_thick');
	await press('cards.border', 'strands.color_red');
	await press('cards.text', 'cards.align_center');
	await expect.poll(stored).toMatchObject({
		color: 'green',
		border: 'dashed',
		border_width: 'thick',
		border_color: 'red',
		text_align: 'center'
	});

	// The board's live update of the last change draws the handles again, which
	// may cut a drag short: drag until the size is saved.
	const corner = node.locator('.svelte-flow__resize-control.bottom.right.handle');
	await expect(async () => {
		await corner.hover();
		const from = (await node.boundingBox())!;
		await page.mouse.down();
		await page.mouse.move(from.x + from.width + 120, from.y + from.height + 90, { steps: 8 });
		await page.mouse.up();
		await expect
			.poll(async () => (await stored()).height ?? 0, { timeout: 2000 })
			.toBeGreaterThan(0);
	}).toPass({ timeout: 20_000 });

	await press('cards.fill', 'cards.auto_size');
	await expect.poll(async () => (await stored()).height ?? 0).toBe(0);

	await page.reload();
	await expect(node.locator('.customNode')).toHaveCSS('border-top-style', 'dashed');
});

test('labels, styles and deletes a strand', async ({ page }) => {
	const ana = await account('ana');
	const board = await boards.create(ana, 'Links');
	const from = await cards.note(ana, board.id, 'Cause');
	const to = await cards.note(ana, board.id, 'Effect');
	await cards.move(ana, from.id, 0, 0);
	await cards.move(ana, to.id, 500, 0);
	await boards.link(ana, board.id, from.id, to.id);
	const strands = async () => (await boards.get(ana, board.id)).strands ?? [];

	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	await expect(page.locator('.svelte-flow__edge')).toHaveCount(1);
	const a = (await page.locator('.svelte-flow__node', { hasText: 'Cause' }).boundingBox())!;
	const b = (await page.locator('.svelte-flow__node', { hasText: 'Effect' }).boundingBox())!;
	await page.mouse.click((a.x + a.width + b.x) / 2, a.y + a.height / 2);

	const toolbar = page.getByRole('toolbar', { name: t('strands.toolbar') });
	const press = (name: string) =>
		toolbar.getByRole('button', { name: t(name), exact: true }).click();
	await press('strands.arrow_end');
	await press('strands.width_thick');
	await press('strands.color_purple');
	await press('strands.label');
	await page.getByPlaceholder(t('strands.label_placeholder')).fill('leads to');
	await page.keyboard.press('Enter');
	await expect
		.poll(async () => (await strands())[0])
		.toMatchObject({ arrow: 'end', width: 'thick', color: 'purple', label: 'leads to' });

	await page.reload();
	const label = page.getByRole('button', { name: 'leads to' });
	await label.click();
	await press('strands.remove');
	await expect(label).toHaveCount(0);
	await expect.poll(strands).toHaveLength(0);
});
