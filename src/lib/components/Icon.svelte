<script lang="ts">
	import { icon as faIcon, type IconDefinition } from '@fortawesome/fontawesome-svg-core';

	let { icon, class: className = '', title }: { icon: IconDefinition; class?: string; title?: string } = $props();
	// FA icon definitions are static, trusted package data.
	const svg = $derived(faIcon(icon, { classes: ['wr-icon'], ...(title ? { title } : {}) }).html.join(''));
</script>

<!-- eslint-disable-next-line svelte/no-at-html-tags -- svg comes from Font Awesome's static icon data, never user input. -->
<span class="inline-flex shrink-0 {className}" aria-hidden={title ? undefined : 'true'}>{@html svg}</span>

<style>
	span :global(svg.wr-icon) {
		height: 1em;
		width: auto;
		overflow: visible;
		fill: currentColor;
	}
</style>
