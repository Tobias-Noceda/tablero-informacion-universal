// Mercado Pago refuses some domains as back_url, so the backend can send the
// payer back to another origin of the same deployment (MP_BASE_BACK_URL). The
// session cookie lives on the public one, so the return page moves there
// before anything asks for a session.

export const RETURN_PATH = '/billing/return';

/**
 * Where the return page at `url` belongs when it was opened on an origin
 * other than `publicUrl`, keeping the query Mercado Pago appended. `null` when
 * it is already home, when no public origin is configured, or for any other
 * page. The hash is left behind: a load function may not read it (SvelteKit
 * throws), and Mercado Pago sends none.
 */
export function publicReturn(url: URL, publicUrl: string | undefined): string | null {
	if (!publicUrl || url.pathname !== RETURN_PATH) return null;

	let base: URL;
	try {
		base = new URL(publicUrl);
	} catch {
		return null;
	}
	if (base.protocol !== 'https:' && base.protocol !== 'http:') return null;
	if (base.origin === url.origin) return null;

	return new URL(url.pathname + url.search, base.origin).href;
}
