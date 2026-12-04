<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import WrapupCard from '#lib/components/WrapupCard.svelte';
	import { CARD_SIZE, type CardFormat, type CardUser } from '#lib/card.ts';
	import ScaledCard from '#lib/components/ScaledCard.svelte';
	import Wordmark from '#lib/components/Wordmark.svelte';
	import {
		faDownload,
		faShareNodes,
		faRotate,
		faXmark,
		faPlus,
		faTriangleExclamation,
		faCircleNotch,
		faHourglassHalf,
		faCheck
	} from '@fortawesome/free-solid-svg-icons';
	import { PROVIDER_ICON, PROVIDER_NAME } from '#lib/icons.ts';
	import { PROVIDERS, type Provider, type PublicUser } from '#lib/types.ts';
	import {
		collectAll,
		loadCache,
		saveCache,
		clearCache,
		providersToCollect,
		type CollectState,
		type ProviderState
	} from '#lib/collector.ts';
	import { computeStats } from '#lib/stats.ts';
	import { localDate } from '#lib/time.ts';
	import { cardToJpegBlob, canShareFiles, downloadBlob, shareBlob } from '#lib/export.ts';

	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	const today = localDate(new Date().toISOString(), tz);
	const year = Number(today.slice(0, 4));

	let me = $state<Record<Provider, PublicUser | null> | null>(null);
	let collect = $state<CollectState>({});
	let format = $state<CardFormat>('portrait');
	let showPrivate = $state(false);
	let cardNode = $state<HTMLElement>();
	let exporting = $state<'download' | 'share' | null>(null);
	let exportError = $state<string | null>(null);
	let shareable = $state(false);
	let now = $state(Date.now());

	const connected = $derived(me ? PROVIDERS.filter((p) => me![p]) : []);
	const finished = $derived(
		connected.length > 0 &&
			connected.every(
				(p) => collect[p] && !['loading', 'waiting', 'idle'].includes(collect[p].status)
			)
	);
	const done = $derived(connected.filter((p) => collect[p]?.status === 'done'));
	const nothingLoaded = $derived(finished && done.length === 0);
	const stats = $derived(
		finished && done.length > 0
			? computeStats(
					done.flatMap((p) => collect[p]!.days),
					done.flatMap((p) => collect[p]!.repos),
					{
						year,
						today,
						privateContributions: done.reduce((t, p) => t + collect[p]!.privateContributions, 0)
					}
				)
			: null
	);
	// Only providers whose data actually loaded are credited on the card.
	const user = $derived<CardUser | null>(
		done.length
			? {
					name: me![done[0]]!.name,
					avatarSrc: me![done[0]]!.avatarUrl,
					handles: done.map((p) => ({ provider: p, login: me![p]!.login }))
				}
			: null
	);
	const hasPrivateRepos = $derived(stats?.topRepos.some((r) => r.repo.private) ?? false);

	async function loadMe() {
		const res = await fetch('/api/me');
		const body: { providers: Record<Provider, PublicUser | null> } = await res.json();
		me = body.providers;
	}

	async function run(force = false) {
		if (force) {
			clearCache(sessionStorage, year);
		}
		const cached = loadCache(sessionStorage, year);
		const initial: CollectState = {};
		for (const p of connected) {
			if (cached?.[p]?.status === 'done') {
				initial[p] = cached[p];
			}
		}
		const todo = providersToCollect(connected, cached);
		if (!todo.length) {
			collect = initial;
			return;
		}
		collect = await collectAll(todo, {
			tz,
			initial,
			onUpdate: (s) => {
				collect = s;
			}
		});
		saveCache(sessionStorage, year, collect);
	}

	async function disconnect(p: Provider) {
		await fetch(`/auth/${p}/logout`, { method: 'POST' });
		await loadMe();
		if (!connected.length) {
			await goto(resolve('/'));
			return;
		}
		const next = { ...collect };
		delete next[p];
		collect = next;
		saveCache(sessionStorage, year, collect);
	}

	async function exportCard(kind: 'download' | 'share') {
		if (!cardNode) {
			return;
		}
		exporting = kind;
		exportError = null;
		try {
			const { width, height } = CARD_SIZE[format];
			const blob = await cardToJpegBlob(cardNode, width, height);
			const filename = `git-yearly-wrap-up-${year}-${format}.jpg`;
			if (kind === 'share') {
				await shareBlob(
					blob,
					filename,
					`My ${year} in commits: ${stats?.total.toLocaleString('en-US')} and counting.`
				);
			} else {
				downloadBlob(blob, filename);
			}
		} catch {
			exportError =
				'Could not create the image. Try again, or switch browsers if it keeps failing.';
		} finally {
			exporting = null;
		}
	}

	function statusText(s: ProviderState | undefined): string {
		if (!s || s.status === 'loading') {
			return s?.progress.total
				? `${s.progress.label} · ${s.progress.done}/${s.progress.total}`
				: (s?.progress.label ?? 'Starting…');
		}
		if (s.status === 'waiting') {
			return `Rate limited, resuming in ${Math.max(0, Math.ceil(((s.waitUntil ?? now) - now) / 1000))}s`;
		}
		if (s.status === 'reconnect') {
			return 'Session expired. Reconnect to include it.';
		}
		if (s.status === 'error') {
			return 'Could not load this time. Refresh data to try again.';
		}
		return `${s.days.reduce((t, d) => t + d.count, 0).toLocaleString('en-US')} commits`;
	}

	onMount(() => {
		shareable = canShareFiles();
		const tick = setInterval(() => (now = Date.now()), 1000);
		void loadMe().then(async () => {
			if (!connected.length) {
				await goto(resolve('/'));
				return;
			}
			await run();
		});
		return () => clearInterval(tick);
	});
</script>

<main
	class="mx-auto grid min-h-[100dvh] max-w-[1400px] gap-10 px-4 py-8 md:px-10 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-16 lg:py-12"
>
	<!-- Below lg this column dissolves so the card can sit right under the title. -->
	<div class="contents lg:sticky lg:top-12 lg:flex lg:flex-col lg:gap-10 lg:self-start">
		<header class="max-lg:order-1">
			<Wordmark {year} />
			<h1 class="mt-6 text-4xl leading-none font-semibold tracking-[-0.04em]">
				Your year<br />in commits.
			</h1>
		</header>

		{#if stats}
			<section aria-labelledby="options" class="flex flex-col gap-6 max-lg:order-3">
				<h2 id="options" class="font-mono text-xs tracking-[0.14em] text-mute uppercase">Card</h2>
				<div
					class="grid grid-cols-2 rounded-full border border-line p-1 text-sm"
					role="radiogroup"
					aria-label="Format"
				>
					{#each [['portrait', 'Portrait · 4:5'], ['landscape', 'Landscape · 16:9']] as [value, label] (value)}
						<button
							type="button"
							role="radio"
							aria-checked={format === value}
							onclick={() => (format = value as CardFormat)}
							class="rounded-full px-3 py-2 transition-colors {format === value
								? 'bg-paper font-medium text-ink'
								: 'text-mute hover:text-paper'}"
						>
							{label}
						</button>
					{/each}
				</div>
				{#if hasPrivateRepos}
					<label class="flex cursor-pointer items-center justify-between gap-4 py-1 text-sm">
						<span>Show private repo names</span>
						<input type="checkbox" bind:checked={showPrivate} class="h-5 w-5 accent-lime" />
					</label>
				{/if}
				<div class="grid gap-3 {shareable ? 'grid-cols-2' : ''}">
					<button
						type="button"
						onclick={() => exportCard('download')}
						disabled={!!exporting}
						class="inline-flex items-center justify-center gap-2 rounded-full bg-lime px-5 py-3 font-semibold text-ink transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
					>
						<Icon
							icon={exporting === 'download' ? faCircleNotch : faDownload}
							class={exporting === 'download' ? 'animate-spin' : ''}
						/>Download .jpg
					</button>
					{#if shareable}
						<button
							type="button"
							onclick={() => exportCard('share')}
							disabled={!!exporting}
							class="inline-flex items-center justify-center gap-2 rounded-full border border-paper/60 px-5 py-3 font-semibold transition-colors hover:border-lime hover:text-lime disabled:opacity-60"
						>
							<Icon
								icon={exporting === 'share' ? faCircleNotch : faShareNodes}
								class={exporting === 'share' ? 'animate-spin' : ''}
							/>Share
						</button>
					{/if}
				</div>
				{#if exportError}<p class="text-sm text-coral" role="alert">{exportError}</p>{/if}
				<button
					type="button"
					onclick={() => run(true)}
					class="inline-flex items-center gap-2 self-start font-mono text-xs text-mute transition-colors hover:text-paper"
				>
					<Icon icon={faRotate} />Refresh data
				</button>
			</section>
		{/if}

		<section aria-labelledby="sources" class="max-lg:order-4">
			<h2 id="sources" class="font-mono text-xs tracking-[0.14em] text-mute uppercase">Sources</h2>
			<ul class="mt-3 divide-y divide-line border-y border-line">
				{#each PROVIDERS as p (p)}
					{@const s = collect[p]}
					<li class="flex items-center gap-4 py-4">
						<Icon icon={PROVIDER_ICON[p]} class="text-2xl {me?.[p] ? 'text-paper' : 'text-mute'}" />
						<div class="min-w-0 flex-1">
							<div class="font-medium tracking-tight">
								{PROVIDER_NAME[p]}{#if me?.[p]}<span class="font-normal text-mute">
										&nbsp;·&nbsp;{me[p].login}
									</span>{/if}
							</div>
							{#if me?.[p]}
								<div
									class="flex items-start gap-1.5 font-mono text-xs leading-relaxed {s?.status ===
										'reconnect' || s?.status === 'error'
										? 'text-coral'
										: 'text-mute'}"
									aria-live="polite"
								>
									{#if !s || s.status === 'loading'}<Icon
											icon={faCircleNotch}
											class="mt-[0.3em] animate-spin"
										/>
									{:else if s.status === 'waiting'}<Icon
											icon={faHourglassHalf}
											class="mt-[0.3em]"
										/>
									{:else if s.status === 'done'}<Icon icon={faCheck} class="mt-[0.3em] text-lime" />
									{:else}<Icon icon={faTriangleExclamation} class="mt-[0.3em]" />{/if}
									<span class={!s || s.status === 'loading' ? 'min-w-0 truncate' : ''}>
										{statusText(s)}
									</span>
								</div>
							{/if}
						</div>
						{#if me?.[p] && s?.status !== 'reconnect'}
							<button
								type="button"
								onclick={() => disconnect(p)}
								class="-mr-2.5 grid size-11 place-items-center rounded-full text-mute transition-colors hover:bg-ink-2 hover:text-coral"
								aria-label="Disconnect {PROVIDER_NAME[p]}"
							>
								<Icon icon={faXmark} />
							</button>
						{:else}
							<a
								href={resolve('/auth/[provider]/login', { provider: p })}
								data-sveltekit-reload
								class="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm transition-colors hover:border-lime hover:text-lime"
							>
								<Icon icon={faPlus} class="text-xs" />{me?.[p] ? 'Reconnect' : 'Connect'}
							</a>
						{/if}
					</li>
				{/each}
			</ul>
		</section>

		{#if stats}
			<section class="space-y-2 font-mono text-xs leading-relaxed text-mute max-lg:order-5">
				{#if me?.github}
					<p>
						GitHub counts public repos only.{#if stats.privateContributions === 0}
							To add an anonymous private-contribution total, turn on “Include private contributions
							on my profile” in GitHub settings, then refresh.{/if}
					</p>
				{/if}
				{#if connected.length > 1}<p>
						A commit pushed to more than one provider is counted once per provider.
					</p>{/if}
				<p>Days are in your timezone ({tz}). GitHub days come as GitHub reports them.</p>
			</section>
		{/if}
	</div>

	<section aria-label="Your card" class="min-w-0 max-lg:order-2 lg:pt-2">
		{#if nothingLoaded}
			<div
				class="mx-auto grid w-full max-w-[min(640px,calc((100dvh-96px)*0.8))] place-items-center rounded-[18px] border border-dashed border-coral/50 p-8 max-lg:py-12 lg:aspect-[4/5]"
			>
				<div class="max-w-[38ch] text-center">
					<Icon icon={faTriangleExclamation} class="text-3xl text-coral" />
					<p class="mt-4 text-xl font-semibold tracking-tight">Nothing to show yet</p>
					<p class="mt-2 text-sm leading-relaxed text-mute">
						None of your sources finished loading. Reconnect the ones marked in the list, or refresh
						to try again.
					</p>
					<button
						type="button"
						onclick={() => run(true)}
						class="mt-5 inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition-colors hover:border-lime hover:text-lime"
					>
						<Icon icon={faRotate} />Refresh data
					</button>
				</div>
			</div>
		{:else if stats && user}
			<ScaledCard {...CARD_SIZE[format]} fitViewport>
				<WrapupCard
					bind:node={cardNode}
					{stats}
					{format}
					{showPrivate}
					{user}
					{today}
					siteUrl={page.url.host}
				/>
			</ScaledCard>
		{:else}
			<div
				class="mx-auto grid w-full max-w-[min(640px,calc((100dvh-96px)*0.8))] place-items-center rounded-[18px] border border-dashed border-line p-8 max-lg:py-12 lg:aspect-[4/5]"
			>
				<div class="text-center">
					<Icon icon={faCircleNotch} class="animate-spin text-3xl text-lime" />
					<p class="mt-4 font-mono text-sm text-mute">Counting your commits…</p>
					<p class="mx-auto mt-2 max-w-[34ch] text-sm leading-relaxed text-mute">
						Bitbucket and GitLab are read repo by repo, so big accounts can take a minute.
					</p>
				</div>
			</div>
		{/if}
	</section>
</main>
