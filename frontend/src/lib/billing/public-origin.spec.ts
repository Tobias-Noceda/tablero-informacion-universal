import { describe, expect, it } from 'vitest';
import { publicReturn } from './public-origin';

const PUBLIC = 'https://corcheria.company';

describe('publicReturn', () => {
	it('moves the return page to the public origin, keeping the query', () => {
		const url = new URL('https://tablero.vercel.app/billing/return?preapproval_id=abc');
		expect(publicReturn(url, PUBLIC)).toBe(
			'https://corcheria.company/billing/return?preapproval_id=abc'
		);
	});

	it('stays when already on the public origin', () => {
		expect(
			publicReturn(new URL('https://corcheria.company/billing/return?a=1'), PUBLIC)
		).toBeNull();
		expect(
			publicReturn(new URL('https://corcheria.company/billing/return'), `${PUBLIC}/`)
		).toBeNull();
	});

	it('only touches the return page', () => {
		expect(publicReturn(new URL('https://tablero.vercel.app/billing/returns'), PUBLIC)).toBeNull();
		expect(publicReturn(new URL('https://tablero.vercel.app/'), PUBLIC)).toBeNull();
		expect(publicReturn(new URL('https://tablero.vercel.app/pricing'), PUBLIC)).toBeNull();
	});

	it('does nothing without a usable public origin', () => {
		const url = new URL('https://tablero.vercel.app/billing/return');
		expect(publicReturn(url, undefined)).toBeNull();
		expect(publicReturn(url, '')).toBeNull();
		expect(publicReturn(url, 'not a url')).toBeNull();
		expect(publicReturn(url, 'javascript:alert(1)')).toBeNull();
	});

	it('uses only the origin of the configured value', () => {
		const url = new URL('https://tablero.vercel.app/billing/return?x=1');
		expect(publicReturn(url, 'https://corcheria.company/some/path')).toBe(
			'https://corcheria.company/billing/return?x=1'
		);
	});
});
