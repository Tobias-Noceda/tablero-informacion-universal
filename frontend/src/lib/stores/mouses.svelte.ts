import { SvelteMap } from 'svelte/reactivity';
import { session } from '$modules/session.svelte';

export type Position = { x: number; y: number };

export type ClientData = {
	// The user's id: one user may be on the board from several tabs.
	id: string;
	position?: Position;
	username: string;
	picture: string;
	color: string;
};

export type Mapper = (p: Position) => Position;

class MousePositions {
	#map = new SvelteMap<string, ClientData>();

	#toFlow = (p: Position) => p;

	updateMappers(flow: Mapper) {
		this.#toFlow = flow;
	}

	// A peer said who it is again: its cursor stays where it was.
	add(id: string, data: ClientData) {
		this.#map.set(id, { ...data, position: this.#map.get(id)?.position });
		return true;
	}

	remove(id: string) {
		return this.#map.delete(id);
	}

	update(id: string, position: Position) {
		const client = this.#map.get(id);
		if (!client) return false;

		// Kept in flow coordinates: the cursors are drawn inside the viewport,
		// so they follow this user's pan and zoom.
		this.#map.set(id, { ...client, position });

		return true;
	}

	convert(position: Position) {
		return this.#toFlow(position);
	}

	data(): IteratorObject<[string, ClientData]> {
		return this.#map.entries();
	}

	// Everyone else on the board, once each however many tabs they have open.
	users(): Omit<ClientData, 'position'>[] {
		const users: Omit<ClientData, 'position'>[] = [];
		for (const { id, username, picture, color } of this.#map.values()) {
			if (!users.some((u) => u.id === id)) users.push({ id, username, picture, color });
		}
		return users;
	}

	clear() {
		this.#map.clear();
	}
}

export const mouses = new MousePositions();
session.onUserChange(() => mouses.clear());
