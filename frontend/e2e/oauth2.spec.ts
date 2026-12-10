import { expect, test } from '@playwright/test';

import { account, api, boards, consent, signIn, t } from './support/stack';

const PROVIDER = 'http://203.0.113.11:8080/calendar';

// The provider's userinfo only answers a request that carries its token, so
// the card shows something only if the credential works end to end.
test('authorizes an OAuth2 credential and a card uses it', async ({ page }) => {
	const ana = await account('ana');
	const board = await boards.create(ana, 'Calendar');
	await signIn(page, ana);
	await page.goto(`/boards/${board.id}`);
	const openPanel = async () => {
		await page.getByRole('button', { name: t('secrets.title') }).click();
		await page.getByRole('button', { name: t('secrets.manage') }).click();
	};
	await openPanel();

	const panel = page.getByRole('dialog');
	await panel.getByRole('button', { name: t('secrets.add_oauth2') }).click();
	await panel.getByPlaceholder('API_KEY').fill('CALENDAR');
	await panel.getByRole('button', { name: 'client_credentials' }).click();
	await page.getByRole('option', { name: 'authorization_code' }).click();
	await panel.getByLabel(t('secrets.client_id')).fill('calendar-app');
	await panel.getByLabel(t('secrets.client_secret')).fill('calendar-secret');
	await panel.getByLabel(t('secrets.token_url')).fill(`${PROVIDER}/token`);
	await panel.getByLabel(t('secrets.auth_url')).fill(`${PROVIDER}/authorize`);
	await panel.getByLabel(t('secrets.scopes')).fill('openid');
	await panel.getByRole('button', { name: t('secrets.save'), exact: true }).click();
	await expect(panel.getByText(t('secrets.pending'))).toBeVisible();

	await panel.getByRole('button', { name: t('secrets.authorize'), exact: true }).click();
	await consent(page, 'ana-calendar');
	await expect(page.getByText(t('secrets.callback_ok'))).toBeVisible();

	await page.goto(`/boards/${board.id}`);
	await openPanel();
	await expect(panel.getByText(t('secrets.authorized'))).toBeVisible();

	await api(
		'POST',
		'/post-its',
		{
			board: board.id,
			title: { text: 'Calendar of {{who}}', vars: true },
			resource: `${PROVIDER}/userinfo`,
			request: { method: 'GET', headers: { Authorization: '$CALENDAR' } },
			response: 'json',
			query: { who: '.sub' },
			rate: 60
		},
		ana.token
	);
	await page.reload();
	await expect(
		page.locator('.svelte-flow__node', { hasText: 'Calendar of ana-calendar' })
	).toBeVisible();
});
