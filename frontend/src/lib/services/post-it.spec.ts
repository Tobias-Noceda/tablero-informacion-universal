import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('$modules/api.svelte', () => ({ request }));

const { execute } = await import('./post-it');

// What the browser's cache goes by: the address, the cache mode and headers.
async function asked(options?: Parameters<typeof execute>[1]) {
	await execute('card', options);
	const [, path, , init] = request.mock.calls[0];
	return { path, init };
}

describe('running a card', () => {
	beforeEach(() => {
		request.mockReset();
		request.mockImplementation(async () => Response.json({ value: '1' }));
	});

	it('lets the browser answer from its copy', async () => {
		expect(await asked()).toEqual({ path: '/v1/post-its/card', init: {} });
	});

	it('asks at another address once the card was edited', async () => {
		expect(await asked({ rev: 3 })).toEqual({ path: '/v1/post-its/card?rev=3', init: {} });
	});

	it('replaces the copy after an edit', async () => {
		expect(await asked({ reload: true })).toEqual({
			path: '/v1/post-its/card',
			init: { cache: 'reload' }
		});
	});

	it('replaces the copy at the same address when forced to refresh', async () => {
		expect(await asked({ fresh: true, rev: 3 })).toEqual({
			path: '/v1/post-its/card?rev=3',
			init: { cache: 'reload', headers: { 'X-Fresh': '1' } }
		});
	});
});
