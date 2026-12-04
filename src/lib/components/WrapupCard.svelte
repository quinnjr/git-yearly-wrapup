<script lang="ts">
	import Icon from './Icon.svelte';
	import { CARD_SIZE, type CardFormat, type CardUser } from '../card';
	import Heatmap from './Heatmap.svelte';
	import {
		faLock,
		faFire,
		faCalendarDay,
		faBolt,
		faChartColumn
	} from '@fortawesome/free-solid-svg-icons';
	import type { Stats } from '../stats';
	import { PROVIDER_ICON, PROVIDER_NAME } from '../icons';
	import { MONTHS, WEEKDAYS, compact, heatmapWeeks, repoLabel, shortDate } from '../format';
	import { dayOfYear } from '../time';
	import { PROVIDERS } from '../types';

	let {
		stats,
		format,
		showPrivate,
		user,
		today,
		siteUrl,
		node = $bindable()
	}: {
		stats: Stats;
		format: CardFormat;
		showPrivate: boolean;
		user: CardUser;
		today: string;
		siteUrl: string;
		node?: HTMLElement;
	} = $props();

	const LANG_COLORS = [
		'var(--color-lime)',
		'var(--color-coral)',
		'var(--color-paper)',
		'oklch(0.72 0.11 220)',
		'oklch(0.8 0.13 85)',
		'var(--color-line)'
	];

	const portrait = $derived(format === 'portrait');
	const size = $derived(CARD_SIZE[format]);
	const pad = $derived(portrait ? 72 : 48);
	const heatWidth = $derived(portrait ? size.width - pad * 2 : size.width - pad * 2 - 440 - 48);
	const gap = $derived(portrait ? 3 : 2);
	const weeks = $derived(heatmapWeeks(stats.year, stats.heatmap).length);
	const cell = $derived((heatWidth - (weeks - 1) * gap) / weeks);
	const digits = $derived(String(stats.total).length);
	const bigSize = $derived(
		portrait
			? digits <= 4
				? 250
				: digits === 5
					? 210
					: 170
			: digits <= 4
				? 156
				: digits === 5
					? 128
					: 104
	);
	const todayIndex = $derived(dayOfYear(today));
	const initials = $derived(
		user.name
			.split(/\s+/)
			.map((w) => w[0])
			.join('')
			.slice(0, 2)
			.toUpperCase()
	);
	const providersUsed = $derived(
		PROVIDERS.filter((p) => user.handles.some((h) => h.provider === p))
	);
	const repos = $derived(stats.topRepos.slice(0, portrait ? 5 : 4));

	const tiles = $derived([
		{
			icon: faFire,
			label: 'Longest streak',
			value: `${stats.longestStreak}`,
			unit: stats.longestStreak === 1 ? 'day' : 'days'
		},
		{
			icon: faCalendarDay,
			label: 'Active days',
			value: `${stats.activeDays}`,
			unit: `/ ${stats.elapsedDays}`
		},
		{
			icon: faBolt,
			label: 'Biggest day',
			value: stats.busiestDay ? shortDate(stats.busiestDay.date) : '—',
			unit: stats.busiestDay ? `${stats.busiestDay.count} commits` : ''
		},
		{
			icon: faChartColumn,
			label: 'Peak month',
			value: stats.busiestMonth ? MONTHS[stats.busiestMonth.month - 1].slice(0, 3) : '—',
			unit: stats.busiestWeekday ? `${WEEKDAYS[stats.busiestWeekday.weekday]}s rule` : ''
		}
	]);
</script>

<div
	bind:this={node}
	class="card relative overflow-hidden bg-ink font-sans text-paper"
	style="width:{size.width}px;height:{size.height}px;padding:{pad}px"
>
	<!-- decorative lime glow -->
	<div
		class="pointer-events-none absolute rounded-full"
		style="width:{portrait ? 900 : 700}px;height:{portrait ? 900 : 700}px;right:-{portrait
			? 420
			: 300}px;top:-{portrait
			? 460
			: 380}px;background:radial-gradient(closest-side, oklch(0.91 0.2 125 / 0.16), transparent)"
	></div>

	<div
		class="relative grid h-full"
		style={portrait
			? 'grid-template-rows:auto auto 1fr auto;row-gap:44px'
			: 'grid-template-columns:440px 1fr;column-gap:48px'}
	>
		{#if portrait}
			{@render header()}
			{@render hero()}
			<div class="flex flex-col justify-between" style="gap:36px">
				{@render tileStrip()}
				<Heatmap
					year={stats.year}
					heatmap={stats.heatmap}
					{todayIndex}
					{cell}
					{gap}
					labelSize={portrait ? 14 : 11}
				/>
				<div class="grid" style="grid-template-columns:1.25fr 1fr;column-gap:56px">
					{@render repoList()}
					{@render languageBlock()}
				</div>
			</div>
			{@render footer()}
		{:else}
			<div class="flex flex-col justify-between">
				{@render header()}
				{@render hero()}
				{@render tileStrip()}
			</div>
			<div class="flex flex-col justify-between">
				<Heatmap
					year={stats.year}
					heatmap={stats.heatmap}
					{todayIndex}
					{cell}
					{gap}
					labelSize={portrait ? 14 : 11}
				/>
				<div class="grid" style="grid-template-columns:1.2fr 1fr;column-gap:36px">
					{@render repoList()}
					{@render languageBlock()}
				</div>
				{@render footer()}
			</div>
		{/if}
	</div>
</div>

{#snippet header()}
	<div class="flex items-center justify-between">
		<div class="flex items-center" style="gap:{portrait ? 20 : 14}px">
			{#if user.avatarSrc}
				<img
					src={user.avatarSrc}
					alt=""
					class="rounded-full object-cover ring-2 ring-lime"
					style="width:{portrait ? 72 : 52}px;height:{portrait ? 72 : 52}px"
				/>
			{:else}
				<div
					class="grid place-items-center rounded-full bg-lime font-bold text-ink"
					style="width:{portrait ? 72 : 52}px;height:{portrait ? 72 : 52}px;font-size:{portrait
						? 28
						: 20}px"
				>
					{initials}
				</div>
			{/if}
			<div>
				<div
					class="font-semibold tracking-tight"
					style="font-size:{portrait ? 32 : 22}px;line-height:1.1"
				>
					{user.name}
				</div>
				<div
					class="flex flex-wrap items-center font-mono text-mute"
					style="font-size:{portrait ? 17 : 13}px;column-gap:14px;margin-top:4px"
				>
					{#each user.handles as h (h.provider)}
						<span class="inline-flex items-center gap-1.5">
							<Icon icon={PROVIDER_ICON[h.provider]} />{h.login}
						</span>
					{/each}
				</div>
			</div>
		</div>
		{#if portrait}
			<div
				class="text-right font-mono uppercase"
				style="font-size:18px;line-height:1.3;letter-spacing:0.12em"
			>
				<div class="text-mute">git yearly wrap-up</div>
				<div class="font-bold text-lime" style="font-size:30px;letter-spacing:0.04em">
					{stats.year}
				</div>
			</div>
		{/if}
	</div>
{/snippet}

{#snippet hero()}
	<div>
		<div
			class="font-mono text-mute uppercase"
			style="font-size:{portrait ? 18 : 13}px;letter-spacing:0.14em"
		>
			commits · jan 1 → {shortDate(today).toLowerCase()}
		</div>
		<div
			class="font-bold text-lime tabular-nums"
			style="font-size:{bigSize}px;line-height:0.86;letter-spacing:-0.065em;margin:{portrait
				? 14
				: 10}px 0 0 -{bigSize * 0.04}px"
		>
			{stats.total.toLocaleString('en-US')}
		</div>
		<div
			class={portrait ? 'flex items-baseline' : 'flex flex-col'}
			style="gap:{portrait ? 16 : 6}px;margin-top:{portrait ? 26 : 18}px"
		>
			<span
				class="font-semibold text-coral"
				style="font-size:{portrait ? 46 : 30}px;letter-spacing:-0.02em;line-height:1"
			>
				{stats.persona.title}
			</span>
			<span class="text-mute" style="font-size:{portrait ? 21 : 15}px">{stats.persona.blurb}</span>
		</div>
	</div>
{/snippet}

{#snippet tileStrip()}
	<div
		class="grid border-y border-line"
		style="grid-template-columns:repeat({portrait ? 4 : 2},1fr)"
	>
		{#each tiles as t, i (t.label)}
			<div
				class="border-line"
				style="padding:{portrait ? '22px 0 22px 22px' : '16px 0 16px 16px'};{i %
					(portrait ? 4 : 2) !==
				0
					? 'border-left-width:1px;'
					: 'padding-left:0;'}{!portrait && i >= 2 ? 'border-top-width:1px;' : ''}"
			>
				<div
					class="flex items-center gap-2 font-mono text-mute uppercase"
					style="font-size:{portrait ? 14 : 11}px;letter-spacing:0.12em"
				>
					<Icon icon={t.icon} class="text-coral" />{t.label}
				</div>
				<div
					class="font-semibold tabular-nums"
					style="font-size:{portrait
						? 40
						: 30}px;letter-spacing:-0.03em;line-height:1.1;margin-top:8px"
				>
					{t.value}
				</div>
				<div class="font-mono text-mute" style="font-size:{portrait ? 15 : 12}px">{t.unit}</div>
			</div>
		{/each}
	</div>
{/snippet}

{#snippet repoList()}
	<div>
		<div
			class="font-mono text-mute uppercase"
			style="font-size:{portrait ? 14 : 11}px;letter-spacing:0.12em;margin-bottom:{portrait
				? 14
				: 8}px"
		>
			Top repos
		</div>
		{#if repos.length === 0}
			<div class="text-mute" style="font-size:{portrait ? 20 : 14}px">
				No commits yet. Plenty of year left.
			</div>
		{/if}
		<ol>
			{#each repos as r, i (r.repo.key)}
				<li
					class="flex items-center border-b border-line/70"
					style="gap:12px;padding:{portrait ? 9 : 5}px 0;font-size:{portrait ? 21 : 15}px"
				>
					<span class="font-mono text-lime" style="width:{portrait ? 30 : 22}px">
						{String(i + 1).padStart(2, '0')}
					</span>
					<Icon icon={PROVIDER_ICON[r.repo.provider]} class="text-mute" />
					{#if r.repo.private && !showPrivate}<Icon icon={faLock} class="text-mute" />{/if}
					<span class="min-w-0 flex-1 truncate font-medium">{repoLabel(r.repo, showPrivate)}</span>
					<span class="font-mono text-mute tabular-nums">{compact(r.count)}</span>
				</li>
			{/each}
		</ol>
	</div>
{/snippet}

{#snippet languageBlock()}
	<div>
		<div
			class="font-mono text-mute uppercase"
			style="font-size:{portrait ? 14 : 11}px;letter-spacing:0.12em;margin-bottom:{portrait
				? 18
				: 10}px"
		>
			Languages
		</div>
		{#if stats.languages.length}
			<div class="flex overflow-hidden rounded-full" style="height:{portrait ? 14 : 10}px;gap:3px">
				{#each stats.languages as l, i (l.name)}
					<div style="flex:{l.pct} 0 0;background:{LANG_COLORS[i % LANG_COLORS.length]}"></div>
				{/each}
			</div>
			<ul style="margin-top:{portrait ? 16 : 10}px">
				{#each stats.languages.slice(0, portrait ? 6 : 4) as l, i (l.name)}
					<li
						class="flex items-center"
						style="gap:10px;padding:{portrait ? 4 : 2}px 0;font-size:{portrait ? 19 : 14}px"
					>
						<span
							class="rounded-full"
							style="width:10px;height:10px;background:{LANG_COLORS[i % LANG_COLORS.length]}"
						></span>
						<span class="flex-1">{l.name}</span>
						<span class="font-mono text-mute tabular-nums">{l.pct.toFixed(1)}%</span>
					</li>
				{/each}
			</ul>
		{:else}
			<div class="text-mute" style="font-size:{portrait ? 20 : 14}px">—</div>
		{/if}
	</div>
{/snippet}

{#snippet footer()}
	<div
		class="flex items-end justify-between font-mono text-mute"
		style="font-size:{portrait ? 16 : 12}px"
	>
		<div class="flex flex-col" style="gap:6px">
			<div class="flex items-center" style="gap:18px">
				{#each providersUsed as p (p)}
					<span class="inline-flex items-center gap-1.5" title={PROVIDER_NAME[p]}>
						<Icon icon={PROVIDER_ICON[p]} class="text-paper" />{stats.byProvider[p].toLocaleString(
							'en-US'
						)}
					</span>
				{/each}
			</div>
			{#if stats.privateContributions > 0}
				<span class="inline-flex items-center gap-1.5">
					<Icon icon={faLock} />+{stats.privateContributions.toLocaleString('en-US')} private GitHub contributions
				</span>
			{/if}
		</div>
		<span class="text-right" style="line-height:1.5">
			{#if !portrait}<span class="block text-lime uppercase" style="letter-spacing:0.12em">
					git yearly wrap-up {stats.year}
				</span>{/if}
			<span class="text-paper/80">{siteUrl}</span>
		</span>
	</div>
{/snippet}
