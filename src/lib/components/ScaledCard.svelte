<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		width,
		height,
		fitViewport = false,
		children
	}: { width: number; height: number; fitViewport?: boolean; children: Snippet } = $props();
	let box = $state(0);
	let vh = $state(0);
	// On large screens, keep the whole card visible without scrolling.
	const maxH = $derived(fitViewport && vh && box > 640 ? vh - 96 : Infinity);
	const scale = $derived(box ? Math.min(1, box / width, maxH / height) : 0);
</script>

<svelte:window bind:innerHeight={vh} />

<div bind:clientWidth={box} class="w-full">
	<div
		class="relative mx-auto overflow-hidden rounded-[18px] shadow-[0_30px_80px_-20px_oklch(0.05_0.02_250/0.9)]"
		style="height:{height * scale}px;width:{width * scale}px"
	>
		<div
			class="absolute top-0 left-0 origin-top-left"
			style="transform:scale({scale});width:{width}px;height:{height}px"
		>
			{@render children()}
		</div>
	</div>
</div>
