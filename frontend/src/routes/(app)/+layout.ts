import { redirect } from '@sveltejs/kit';
import { publicReturn } from '$lib/billing/public-origin';
import { session } from '$modules/session.svelte';
import type { LayoutLoad } from './$types';

// Everything in (app) needs a user: the first visit trades the refresh cookie
// for a session, anyone without one goes to sign in and comes back here. The
// bare home address shows what the app is about instead.
export const load: LayoutLoad = async ({ url }) => {
	// Mercado Pago may bring the payer back to another origin of this
	// deployment, where there is no session cookie: move first.
	const home = publicReturn(url, import.meta.env.VITE_PUBLIC_URL);
	if (home) redirect(302, home);

	await session.bootstrap();

	if (session.status !== 'authenticated') {
		if (url.pathname === '/') redirect(302, '/about');
		redirect(302, `/login?${new URLSearchParams({ next: url.pathname + url.search })}`);
	}
};
