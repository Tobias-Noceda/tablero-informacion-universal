import { expect, test } from '@playwright/test';

import { account, api, boards, signIn, t } from './support/stack';

test('writes, edits and deletes a card type of the board', async ({ page }) => {
	const ana = await account('ana', 'pro');
	const board = await boards.create(ana, 'Types');
	const stored = async () =>
		(await api('GET', `/boards/${board.id}/postit-templates`, undefined, ana.token)) ?? [];

	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	await page.getByRole('button', { name: t('nodes.title') }).click();
	await page.getByRole('button', { name: t('nodes.create'), exact: true }).click();
	const panel = page.getByRole('dialog');
	const save = panel.getByRole('button', { name: t('postit_templates.save'), exact: true });
	await panel.getByRole('tab', { name: t('postit_templates.tab_board') }).click();
	await panel.getByRole('button', { name: t('postit_templates.new') }).click();

	await save.click();
	await expect(panel.getByText(t('postit_templates.err_name'))).toBeVisible();

	await panel.getByLabel(t('postit_templates.name')).fill('Counter');
	await panel
		.getByLabel(t('postit_templates.resource'))
		.fill('http://203.0.113.10:8080/value?delay=0');
	const outputs = panel.getByRole('group', { name: t('postit_templates.outputs') });
	const field = (key: string) => outputs.getByPlaceholder(t(key), { exact: true });
	await field('postit_templates.field_name').fill('count');
	await field('postit_templates.label').fill('Count');
	await field('postit_templates.query').fill('.value');
	await panel.getByLabel(t('postit_templates.card_title')).fill('Served {{count}}');
	await save.click();

	const row = panel.getByRole('listitem').filter({ hasText: 'Counter' });
	await expect(row).toBeVisible();
	expect(await stored()).toMatchObject([{ name: 'Counter', query: { count: '.value' } }]);

	await row.getByRole('button', { name: t('postit_templates.edit') }).click();
	await panel.getByLabel(t('postit_templates.name')).fill('Served numbers');
	await save.click();
	const renamed = panel.getByRole('listitem').filter({ hasText: 'Served numbers' });
	await expect(renamed).toBeVisible();

	page.on('dialog', (dialog) => dialog.accept());
	await renamed.getByRole('button', { name: t('postit_templates.delete') }).click();
	await expect(panel.getByText(t('postit_templates.empty'))).toBeVisible();
	expect(await stored()).toHaveLength(0);
});
