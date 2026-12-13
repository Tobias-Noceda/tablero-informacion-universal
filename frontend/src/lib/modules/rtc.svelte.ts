import { Peer, type DataConnection } from 'peerjs';

import { mouses, type ClientData } from '$stores/mouses.svelte';

import { SvelteMap } from 'svelte/reactivity';

// Where cards being dragged are right now, in flow coordinates: [id, x, y].
export type NodeMoves = [string, number, number][];

export class RTC {
	// Dark enough for white text on top (the cursor's name label), and
	// visible on both themes.
	private static readonly COLORS = [
		'#ef4444',
		'#f97316',
		'#d97706',
		'#16a34a',
		'#0d9488',
		'#2563eb',
		'#7c3aed',
		'#db2777'
	];

	private readonly connections = new SvelteMap<string, DataConnection>();
	private readonly peer: Peer;
	private readonly me: ClientData;

	constructor(
		id: string,
		clients: Record<string, string>,
		me: Pick<ClientData, 'id' | 'username' | 'picture'>,
		private readonly onNodeMoves: (moves: NodeMoves) => void
	) {
		this.peer = new Peer(id);
		this.me = { ...me, color: RTC.colorOf(me.id) };

		// Whoever calls us sends who they are in the metadata; we answer with a
		// hello once the channel opens, so both ends know each other.
		this.peer.on('connection', (conn) =>
			this.setPeerConnection(conn, RTC.isClient(conn.metadata) ? conn.metadata : undefined)
		);
		this.peer.on('error', console.error);

		this.peer.on('open', () =>
			Object.keys(clients).forEach((peer) => {
				const conn = this.peer.connect(peer, { reliable: true, metadata: this.me });
				this.setPeerConnection(conn);
			})
		);
	}

	update(data: [number, number]) {
		this.broadcast(data);
	}

	// Only a preview while dragging: the drop saves the position, and the
	// board update that follows is what every client ends up with.
	moveNodes(moves: NodeMoves) {
		this.broadcast({ nodes: moves });
	}

	private broadcast(data: unknown) {
		this.connections
			.values()
			.filter((c) => c.open)
			.forEach((c) => c.send(data));
	}

	close() {
		this.peer.destroy();
		this.connections.clear();
		mouses.clear();
	}

	// `data` is what the caller sent in the metadata; otherwise the peer is
	// shown once its hello arrives.
	private setPeerConnection(conn: DataConnection, data?: ClientData) {
		const id = conn.peer;

		conn.on('open', () => {
			this.connections.set(id, conn);
			if (data) mouses.add(id, RTC.withColor(data));
			conn.send({ hello: this.me });

			conn.on('data', (data) => {
				if (Array.isArray(data) && RTC.isNumber(data[0]) && RTC.isNumber(data[1])) {
					const pos = { x: data[0], y: data[1] };
					mouses.update(id, pos);
				} else if (RTC.isHello(data)) {
					mouses.add(id, RTC.withColor(data.hello));
				} else if (RTC.isNodeMoves(data)) {
					this.onNodeMoves(data.nodes);
				}
			});
		});

		conn.on('close', () => {
			this.connections.delete(id);
			mouses.remove(id);

			console.log('Lost', id);
		});

		conn.on('error', console.error);
	}

	private static isNumber(n: unknown): n is number {
		return Number.isFinite(n);
	}

	private static isNodeMoves(data: unknown): data is { nodes: NodeMoves } {
		const nodes = (data as { nodes?: unknown } | null)?.nodes;
		return (
			Array.isArray(nodes) &&
			nodes.every(
				(m) =>
					Array.isArray(m) && typeof m[0] === 'string' && RTC.isNumber(m[1]) && RTC.isNumber(m[2])
			)
		);
	}

	private static isClient(data: unknown): data is ClientData {
		const c = data as Partial<ClientData> | null;
		return (
			typeof c?.id === 'string' && typeof c.username === 'string' && typeof c.picture === 'string'
		);
	}

	private static isHello(data: unknown): data is { hello: ClientData } {
		return RTC.isClient((data as { hello?: unknown } | null)?.hello);
	}

	// Only what a peer says about itself is kept, and its colour comes from
	// its user id, so everyone sees the same person in the same colour.
	private static withColor({ id, username, picture }: ClientData): ClientData {
		return { id, username, picture, color: RTC.colorOf(id) };
	}

	private static colorOf(user: string) {
		let hash = 0;
		for (const ch of user) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
		return RTC.COLORS[Math.abs(hash) % RTC.COLORS.length];
	}
}
