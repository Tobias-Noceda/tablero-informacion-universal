<script lang="ts">
	import { untrack } from 'svelte';
	import {
		SvelteFlow,
		Controls,
		useSvelteFlow,
		useConnection,
		type Node,
		type Edge,
		ConnectionMode,
		Panel,
		type Connection
	} from '@xyflow/svelte';

	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	import { useDnD } from '$providers/DnDProvider.svelte';

	import * as postItsApi from '$services/post-it';
	import * as edgesApi from '$services/edge';
	import type { Board, BoardRole } from '$types/api';
	import SecretsPanel from '$layouts/Secrets/SecretsPanel.svelte';
	import * as secretsApi from '$services/secrets';
	import type { PostItSettings, SecretMeta } from '$types/api';
	import { uuid } from '$lib/utils';
	import { nodeTypesFor } from '$components/Nodes/node-map';
	import { wellKnowns } from '$stores/well-knowns.svelte';
	import { edgesMap } from '$components/Edges/edge-map';
	import { setStrandEditor } from '$lib/strands/editor';
	import { applyPatch, strandToEdge } from '$lib/strands/style';
	import { setCardEditor, type CardBounds } from '$lib/cards/editor';
	import { applyCardPatch, resizePatch } from '$lib/cards/style';
	import type { CardStyle, StrandStyle } from '$types/api';
	import { mouses } from '$stores/mouses.svelte';
	import { theme } from '$stores/theme.svelte';
	import Realtime from './Realtime.svelte';
	import Cursors from './Cursors.svelte';
	import Presence from './Presence.svelte';
	import StrandHint from '$components/StrandHint/StrandHint.svelte';
	import { markStrandHintSeen, showStrandHint, strandHintSeen } from '$lib/strands/hint';
	import { session } from '$modules/session.svelte';
	import type { NodeMoves, Update } from '$modules/realtime.svelte';
	import { isManagingSecrets, setManagingSecrets } from '$stores/sidebar';
	import { results } from '$stores/postit-results.svelte';
	import { boardPath, nodePath } from '$lib/helpers/routes';
	import NodeDetail, { type PostItData } from './NodeDetail.svelte';
	import { boardPlan } from '$stores/plan.svelte';
	import { canAddNode } from '$lib/billing/can';

	import NodeConfigurationPanel from '$layouts/NodeConfiguration/NodeConfigurationPanel.svelte';
	import OneOffCardPanel from '$layouts/OneOffCard/OneOffCardPanel.svelte';
	import { nodeType, ONE_OFF } from '$lib/well-knowns/one-off';
	import { mapPostitWithTitle } from '$lib/helpers/post-it';
	import { m } from '$lib/paraglide/messages';
	import { toast } from '$stores/toast.svelte';

	let {
		nodes,
		edges,
		role,
		readOnly = false,
		boardId,
		orgId,
		boardUpdate
	}: {
		nodes: Node[];
		edges: Edge[];
		role: BoardRole;
		/** A phone: the board is looked at, its cards can only be deleted. */
		readOnly?: boolean;
		boardId: string;
		orgId?: string;
		boardUpdate: (update: Update) => void;
	} = $props();

	// Viewers look: no dragging or connecting and no deleting (the board
	// layout hides the cards and credentials; the backend refuses it anyway).
	const canDelete = $derived(role === 'owner' || role === 'editor');
	// A phone (readOnly) keeps deleting but nothing else.
	const canEdit = $derived(canDelete && !readOnly);

	let settingsVersion = $state(0);

	// The open card lives in the URL (`.../nodes/:nodeId`), so its detail can
	// be shared with a link and the browser's back button closes it.
	const selectedNodeId = $derived(page.params.nodeId ?? null);
	let selectedNode = $derived(nodes.find((n) => n.id === selectedNodeId) ?? null);
	let selectedEdgeId = $state<string | null>(null);

	const navigation = { noScroll: true, keepFocus: true };

	const openNode = (id: string) => goto(resolve(nodePath(boardId, id, orgId)), navigation);

	const closeNode = () => {
		if (selectedNodeId) goto(resolve(boardPath(boardId, orgId)), navigation);
	};

	// Everything this user may bind on this board, wherever it lives.
	let usableSecrets = $state<SecretMeta[]>([]);

	// Refreshed whenever the panel closes, so a credential added there is
	// immediately pickable when creating a node.
	$effect(() => {
		if ($isManagingSecrets || !canEdit) return;
		secretsApi
			.usable(boardId)
			.then((s) => (usableSecrets = s))
			.catch(() => (usableSecrets = []));
	});
	let creatingNode = $state<Board['postits'][number] | null>(null);
	let paramValues = $state<Record<string, string>>({});

	let editingNode = $state<PostItData | null>(null);

	// A card with its own request (no card type) has its own form.
	let creatingOneOff = $state<{ id: string; position: { x: number; y: number } } | null>(null);
	let editingOneOff = $state<{ node: PostItData; settings: PostItSettings } | null>(null);

	// Recomputed only when the set of card types changes, not on every move.
	const typeKeys = $derived(
		[...new Set([...wellKnowns.all.map((wk) => wk.key), ...nodes.map((n) => n.type)])].join(',')
	);
	const nodeTypes = $derived.by(() => {
		void typeKeys;
		return untrack(() => nodeTypesFor(wellKnowns.all, nodes.map((n) => n.type)));
	});

	const { screenToFlowPosition } = useSvelteFlow();
	// While a strand is being drawn, a whole card is a place to drop it, not
	// only its edge (the `connecting` rules in Nodes/index.css).
	const connection = useConnection();

	mouses.updateMappers(screenToFlowPosition);

	const type = useDnD();

	const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

	// Board handlers
	const onDragOver = (event: DragEvent) => {
		event.preventDefault();

		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'move';
		}
	};

	const onDrop = async (event: DragEvent) => {
		event.preventDefault();

		// At the plan's card limit the cards sidebar offers nothing to drop.
		if (!type.current || !canEdit || !canAddNode(boardPlan.limits, nodes.length)) {
			return;
		}

		const position = screenToFlowPosition({
			x: event.clientX,
			y: event.clientY
		});

		// if (wellKnowns.parameters(type.current).length === 0) {
		// 	const newPostIt = await postItsApi.create_well_known(boardId, title, type.current, {});
		// 	await postItsApi.move(newPostIt.id, position.x, position.y);
		// 	nodes = [...nodes, { id: newPostIt.id, position, type: type.current } as Node];
		// 	return;
		// }

		if (type.current === ONE_OFF) {
			creatingOneOff = { id: uuid(), position };
			return;
		}

		paramValues = Object.fromEntries(
			wellKnowns.parameters(type.current).map((p) => [p.key, p.default ?? ''])
		);
		creatingNode = {
			id: uuid(),
			type: type.current,
			position
		};
	};

	const onBoardClick = () => {
		closeNode();
		selectedEdgeId = null;
	};

	const persistNode = (action: 'create' | 'update', newNode: Node) => {
		if (!canEdit) return;
		if (action === 'update') {
			nodes = nodes.map((n) => (n.id === newNode.id ? { ...newNode, data: { ...n.data, ...newNode.data } } : n));
			selectedNode = newNode;
			settingsVersion++;
			// The edit dropped the cached answer: a normal request runs it again.
			results.rerun(newNode.id);
		} else if (action === 'create') {
			nodes = [...nodes, { ...newNode }];
		}
		creatingNode = null;
		editingNode = null;
		creatingOneOff = null;
		editingOneOff = null;
		paramValues = {};
	};

	const deleteNode = async (node: Node) => {
		if (!canDelete) return;
		await postItsApi.del(node.id).then((deletedEdges) => {
			edges = edges.filter((e) => !deletedEdges.map((edge) => edge.id).includes(e.id));
		});
		nodes = nodes.filter((n) => n.id !== node.id);
		results.drop(node.id);
	};

	// Node handlers
	const onNodeClick = async (event: { event: MouseEvent | TouchEvent; node: Node }) => {
		event.event.preventDefault();
		event.event.stopPropagation();
		if (selectedNodeId === event.node.id) {
			closeNode();
		} else {
			openNode(event.node.id);
		}
		selectedEdgeId = null;
	};

	let realtime = $state<ReturnType<typeof Realtime>>();

	// Others see the cards move while this user drags them; the drop saves.
	const onNodeDrag = (event: { nodes: Node[] }) => {
		realtime?.moveNodes(event.nodes.map((n) => [n.id, n.position.x, n.position.y]));
	};

	// Cards another user is dragging. One this user is dragging stays put.
	const onNodeMoves = (moves: NodeMoves) => {
		const moved = new Map(moves.map(([id, x, y]) => [id, { x, y }]));
		nodes = nodes.map((n) => {
			const position = moved.get(n.id);
			return position && !n.dragging ? { ...n, position } : n;
		});
	};

	const onNodeDragStop = async (event: {
		targetNode: Node | null;
		nodes: Node[];
		event: MouseEvent | TouchEvent;
	}) => {
		const node = event.targetNode;
		if (!node) return;
		try {
			await postItsApi.move(node.id, node.position.x, node.position.y);
		} catch (err) {
			console.error('Could not move the card:', err);
		}
	};

	// Edge handlers
	const onEdgeClick = async (event: { event: MouseEvent; edge: Edge }) => {
		event.event.preventDefault();
		event.event.stopPropagation();
		selectedEdgeId = selectedEdgeId === event.edge.id ? null : event.edge.id;
		closeNode();
	};

	// The change shows at once and is undone if the backend refuses it.
	const updateStrand = async (id: string, patch: StrandStyle) => {
		const before = edges.find((e) => e.id === id);
		if (!canEdit || !before) return;

		edges = edges.map((e) => (e.id === id ? applyPatch(e, patch) : e));
		try {
			await edgesApi.update(boardId, id, patch);
		} catch (err) {
			console.error('Could not restyle the connection:', err);
			edges = edges.map((e) => (e.id === id ? { ...e, data: { ...before.data, isSelected: e.data?.isSelected } } : e));
		}
	};

	const removeStrand = (id: string) => {
		if (!canEdit) return;
		edgesApi.disconnect(boardId, id);
		edges = edges.filter((e) => e.id !== id);
		if (selectedEdgeId === id) selectedEdgeId = null;
	};

	setStrandEditor({
		get canEdit() {
			return canEdit;
		},
		select: (id) => {
			selectedEdgeId = id;
			closeNode();
		},
		update: updateStrand,
		remove: removeStrand
	});

	// The change shows at once and is undone if the backend refuses it.
	const restyleCard = async (id: string, patch: CardStyle) => {
		const before = nodes.find((n) => n.id === id);
		if (!canEdit || !before) return;

		nodes = nodes.map((n) => (n.id === id ? applyCardPatch(n, patch) : n));
		try {
			await postItsApi.style(id, patch);
		} catch (err) {
			console.error('Could not restyle the card:', err);
			nodes = nodes.map((n) =>
				n.id === id ? { ...before, data: { ...before.data, isSelected: n.data?.isSelected } } : n
			);
		}
	};

	// Svelte Flow already drew the new size; this keeps it within the limits
	// and saves it, and the corner too when a top or left handle moved it.
	const resizeCard = async (id: string, bounds: CardBounds, moved: boolean) => {
		if (!canEdit) return;
		const size = resizePatch(bounds.width, bounds.height);
		nodes = nodes.map((n) => (n.id === id ? applyCardPatch(n, size) : n));
		try {
			await Promise.all([
				postItsApi.style(id, size),
				moved ? postItsApi.move(id, bounds.x, bounds.y) : undefined
			]);
		} catch (err) {
			console.error('Could not resize the card:', err);
		}
	};

	// The copy is added at once; the board's live update brings the same card.
	const duplicateCard = async (id: string) => {
		if (!canEdit) return;
		try {
			const copy = await postItsApi.duplicate(id);
			const node = mapPostitWithTitle({ ...copy, type: nodeType(copy.type) });
			if (!nodes.some((n) => n.id === node.id)) nodes = [...nodes, node];
		} catch (err) {
			// A plan limit is told by the API layer; anything else here.
			if (err instanceof postItsApi.PostItError && err.status === 402) return;
			toast.notify({
				title: m['cards.duplicate_failed'](),
				description: err instanceof postItsApi.PostItError ? err.message : '',
				variant: 'destructive'
			});
		}
	};

	setCardEditor({
		get canEdit() {
			return canEdit;
		},
		get canAdd() {
			return canAddNode(boardPlan.limits, nodes.length);
		},
		restyle: restyleCard,
		resized: resizeCard,
		duplicate: duplicateCard
	});

	// How to draw the first strand, until one is drawn or it is dismissed.
	let strandHintDone = $state(strandHintSeen(session.userId));
	const strandHint = $derived(
		showStrandHint({ canEdit, cards: nodes.length, strands: edges.length, seen: strandHintDone })
	);
	function dismissStrandHint() {
		strandHintDone = true;
		markStrandHintSeen(session.userId);
	}

	const onConnect = async (connection: Connection) => {
		const exists = edges.find(
			(e) => e.source === connection.source && e.target === connection.target
		);
		if (exists) {
			// assert if it is a uuid
			if (exists.id.match(uuidRegex)) {
				console.log('Edge already exists:', exists);
				return;
			} else {
				edges = edges.filter((e) => e.id !== exists.id);
			}
		}

		const strand = await edgesApi.connect(boardId, connection.source, connection.target);
		edges = [...edges, strandToEdge(strand)];
		dismissStrandHint();
	};

	// Backspace in a field of the detail drawer edits the field, not the board.
	const isTyping = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

	// Keyboard shortcuts. Svelte Flow's own delete key is off (`deleteKey`):
	// it would remove cards and strands locally, for viewers too, without
	// telling the backend.
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			closeNode();
			return;
		}
		if (!canEdit || isTyping(event.target)) return;
		if (event.key === 'Delete' || event.key === 'Backspace') {
			if (selectedEdgeId) {
				removeStrand(selectedEdgeId);
			} else if (selectedNode) {
				deleteNode(selectedNode);
			}
		}
	};

	const onEditStart = (node: PostItData) => {
		if (!canEdit) return;
		if (node.type === ONE_OFF) {
			if (node.settings) editingOneOff = { node: { ...node }, settings: node.settings };
			return;
		}
		if (!wellKnowns.byKey(node.type)) return;
		editingNode = { ...node };
		paramValues = node.paramValues;
	};

	// Effects
	// The cards sidebar offers new cards only below the plan's limit.
	$effect(() => {
		boardPlan.nodes = nodes.length;
	});

	$effect(() => {
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	});

	// Highlights the open card, also after a live update replaced the nodes.
	$effect(() => {
		const id = selectedNodeId;
		if (nodes.some((n) => (n.data?.isSelected ?? false) !== (n.id === id))) {
			nodes = nodes.map((n) => ({ ...n, data: { ...n.data, isSelected: n.id === id } }));
		}
	});

	// Highlights the selected strand, also after a live update replaced the edges.
	$effect(() => {
		const id = selectedEdgeId;
		if (edges.some((e) => (e.data?.isSelected ?? false) !== (e.id === id))) {
			edges = edges.map((e) => ({ ...e, data: { ...e.data, isSelected: e.id === id } }));
		}
	});

	// A strand deleted elsewhere is no longer selected.
	$effect(() => {
		if (selectedEdgeId && !edges.some((e) => e.id === selectedEdgeId)) selectedEdgeId = null;
	});

	// A link to a card that is not (or no longer) on the board opens the board.
	$effect(() => {
		if (selectedNodeId && !selectedNode) {
			goto(resolve(boardPath(boardId, orgId)), { ...navigation, replaceState: true });
		}
	});

	$effect(() => {
		if (creatingNode || creatingOneOff) {
			selectedEdgeId = null;
			untrack(closeNode);
		}
	});
</script>

<div class="relative flex flex-row flex-1 min-h-0 h-full w-full">
	<main class="dndflow">
		<Realtime bind:this={realtime} {boardId} {boardUpdate} {onNodeMoves}>
			<div class="reactflow-wrapper" class:connecting={connection.current.inProgress}>
				<SvelteFlow
					bind:nodes
					bind:edges
					{nodeTypes}
					edgeTypes={edgesMap}
					defaultEdgeOptions={{ type: 'floating' }}
					fitView
					connectionMode={ConnectionMode.Loose}
					nodesDraggable={canEdit}
					nodesConnectable={canEdit}
					deleteKey={null}
					ondragover={onDragOver}
					ondrop={onDrop}
					onnodeclick={onNodeClick}
					onnodedrag={onNodeDrag}
					onnodedragstop={onNodeDragStop}
					onedgeclick={onEdgeClick}
					onconnect={onConnect}
					onpaneclick={onBoardClick}
					colorMode={theme.colorMode}
					class="bg-transparent!"
					attributionPosition={undefined}
				>
					<Controls />
					<Cursors />
					<Panel position="top-right">
						<Presence />
					</Panel>
					{#if strandHint}
						<Panel position="bottom-center">
							<StrandHint ondismiss={dismissStrandHint} />
						</Panel>
					{/if}
				</SvelteFlow>
			</div>
		</Realtime>
	</main>
	{#if selectedNode}
		<NodeDetail node={selectedNode} {canEdit} {canDelete} {settingsVersion} onedit={onEditStart} onback={closeNode} ondelete={deleteNode} />
	{/if}

	{#if $isManagingSecrets}
		<SecretsPanel board={boardId} onclose={() => setManagingSecrets(false)} />
	{/if}

	{#if creatingOneOff || editingOneOff}
		{#key creatingOneOff?.id ?? editingOneOff?.node.id}
			<OneOffCardPanel
				{boardId}
				{usableSecrets}
				creating={creatingOneOff}
				editing={editingOneOff}
				onclose={() => {
					creatingOneOff = null;
					editingOneOff = null;
				}}
				onPersistNode={persistNode}
			/>
		{/key}
	{/if}

	<NodeConfigurationPanel
		{boardId}
		{creatingNode}
		currentPostIt={editingNode}
		{paramValues}
		{usableSecrets}
		onclose={() => {
			creatingNode = null;
			editingNode = null;
		}}
		onPersistNode={persistNode}
	/>
</div>

<style>
	main.dndflow {
		display: flex;
		flex-direction: column;
		/* min-width: 0 lets the flex item shrink below its content, so a wide dock scrolls instead of stretching it */
		flex: 1 1 0;
		min-width: 0;
	}

	:global(.svelte-flow__attribution) {
		display: none;
	}

	/* The strand being drawn goes under the cards (it renders before them),
	   like the finished floating edges, instead of over its own card. */
	:global(.svelte-flow svg.svelte-flow__connectionline) {
		z-index: 0;
	}
</style>
