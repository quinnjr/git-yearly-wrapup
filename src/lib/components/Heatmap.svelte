<script lang="ts">
	import { heatLevel, heatmapWeeks, MONTHS } from '../format';

	let {
		year,
		heatmap,
		todayIndex,
		cell,
		gap,
		labelSize
	}: {
		year: number;
		heatmap: number[];
		todayIndex: number;
		cell: number;
		gap: number;
		labelSize: number;
	} = $props();

	const weeks = $derived(heatmapWeeks(year, heatmap));
	const max = $derived(Math.max(0, ...heatmap));
	const lead = $derived(new Date(Date.UTC(year, 0, 1)).getUTCDay());
	const months = $derived(
		MONTHS.map((name, m) => {
			const index = (Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
			return { name: name.slice(0, 3), left: Math.floor((lead + index) / 7) * (cell + gap) };
		})
	);
	const LEVEL = [
		'var(--color-heat-0)',
		'var(--color-heat-1)',
		'var(--color-heat-2)',
		'var(--color-heat-3)',
		'var(--color-heat-4)'
	];
</script>

<div role="img" aria-label="Daily commit heatmap for {year}">
	<div class="flex" style="gap:{gap}px">
		{#each weeks as week, w (w)}
			<div class="flex flex-col" style="gap:{gap}px">
				{#each week as day, d (d)}
					<div
						style="width:{cell}px;height:{cell}px;border-radius:{Math.max(
							2,
							cell / 5
						)}px;background:{day ? LEVEL[heatLevel(day.count, max)] : 'transparent'};opacity:{day &&
						day.index > todayIndex
							? 0.35
							: 1}"
					></div>
				{/each}
			</div>
		{/each}
	</div>
	<div
		class="relative font-mono text-mute uppercase"
		style="height:{labelSize * 1.6}px;margin-top:{labelSize *
			0.6}px;font-size:{labelSize}px;letter-spacing:0.08em"
	>
		{#each months as m (m.name)}
			<span class="absolute top-0" style="left:{m.left}px">{m.name}</span>
		{/each}
	</div>
</div>
