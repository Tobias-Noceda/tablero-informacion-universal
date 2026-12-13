<script lang="ts">
	import Avatar from '$components/Avatar/Avatar.svelte';
	import Tooltip from '$components/Tooltip/Tooltip.svelte';
	import { m } from '$lib/paraglide/messages';
	import { session } from '$modules/session.svelte';
	import { mouses } from '$stores/mouses.svelte';

	// Avatars shown before the rest fold into a "+N".
	const MAX_SHOWN = 4;

	const me = $derived(session.user);
	// This user's other tabs are not someone else.
	const others = $derived(mouses.users().filter((u) => u.id !== me?.id));
	const shown = $derived(others.slice(0, MAX_SHOWN));
	const rest = $derived(others.slice(MAX_SHOWN));
</script>

<!-- Only when someone else is here: alone, the row says nothing. -->
{#if me && others.length > 0}
	<ul class="mr-8 flex flex-row items-center -space-x-2" aria-label={m['presence.label']()}>
		<li>
			<Tooltip content={m['presence.you']({ name: me.name })} placement="bottom-left" reference="mouse">
				<span class="block size-9 rounded-full bg-background ring-2 ring-border">
					<Avatar src={me.picture ?? ''} size="auto" />
				</span>
			</Tooltip>
		</li>
		{#each shown as user (user.id)}
			<li>
				<Tooltip content={user.username} placement="bottom-left" reference="mouse">
					<span
						class="block size-9 rounded-full bg-background ring-2"
						style:--tw-ring-color={user.color}
					>
						<Avatar src={user.picture} size="auto" />
					</span>
				</Tooltip>
			</li>
		{/each}
		{#if rest.length > 0}
			<li>
				<Tooltip content={rest.map((u) => u.username).join(', ')} placement="bottom-left" reference="mouse">
					<span
						class="flex size-9 items-center justify-center rounded-full bg-secondary text-secondary-text text-xs font-medium ring-2 ring-background"
						aria-label={m['presence.more']({ count: rest.length })}
					>
						+{rest.length}
					</span>
				</Tooltip>
			</li>
		{/if}
	</ul>
{/if}
