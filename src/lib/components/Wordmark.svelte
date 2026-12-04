<script lang="ts">
	import { resolve } from '$app/paths';

	let { year }: { year: number } = $props();
</script>

<a
	href={resolve('/')}
	class="group inline-flex items-baseline gap-2 font-mono text-sm tracking-[0.14em] uppercase"
>
	<span class="text-lime">git yearly wrap-up</span>
	<span class="text-mute transition-colors duration-200 group-hover:text-paper">{year}</span>
</a>
