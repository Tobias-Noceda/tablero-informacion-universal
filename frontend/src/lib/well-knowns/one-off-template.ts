// A one-off card saved as a card type (a post-it template) to reuse it.
// The template form opens filled in from the card, to be named and checked.

import type { Draft, ParameterRow, Row } from './draft';
import { bodyCredentialNames, type OneOffDraft, type ValueRow } from './one-off';

/** A name to start from: the card's title without its {{values}}. */
export function nameFrom(title: string): string {
	return title
		.replace(/\{\{\s*[^}]*\}\}/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/[\s:–-]+$/, '')
		.trim()
		.slice(0, 80);
}

/**
 * The template form filled in from the card. A credential the card uses
 * becomes a credential parameter ($credential, $credential_2, …), so whoever
 * uses the card type picks their own instead of reusing the card's.
 */
export function templateDraftFrom(card: OneOffDraft): Draft {
	const parameters: ParameterRow[] = [];
	const credential = (label: string) => {
		const key = parameters.length === 0 ? '$credential' : `$credential_${parameters.length + 1}`;
		parameters.push({ key, label, type: 'secret', placeholder: '', default: '' });
		return key;
	};
	const values = (list: ValueRow[]): Row[] =>
		list
			.filter((row) => row.key.trim())
			.map((row) => {
				if (!row.credential) return { key: row.key.trim(), value: row.value.trim() };
				return { key: row.key.trim(), value: credential(row.key.trim()) };
			});

	const headers = values(card.headers);
	const queries = values(card.queries);
	// Edited as text, so the body keeps how it was written. A name followed by
	// a colon is an object key, never a credential.
	let body = card.method === 'POST' ? card.body : '';
	for (const name of bodyCredentialNames(body) ?? []) {
		const key = credential(name);
		body = body.replace(new RegExp(`"\\$${name}"(?!\\s*:)`, 'g'), () => `"${key}"`);
	}
	const outputs = card.outputs
		.filter((output) => output.key.trim() || output.query.trim())
		.map((output) => ({
			key: output.key.trim(),
			label: output.key.trim(),
			query: output.query.trim(),
			example: ''
		}));

	return {
		name: nameFrom(card.title),
		description: '',
		resource: card.resource.trim(),
		method: card.method,
		body,
		response: card.response,
		rate: card.rate,
		headers,
		queries,
		parameters,
		outputs: outputs.length > 0 ? outputs : [{ key: '', label: '', query: '', example: '' }],
		title: card.title
	};
}
