<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import WrapupCard, { CARD_SIZE, type CardFormat, type CardUser } from '#lib/components/WrapupCard.svelte';
	import ScaledCard from '#lib/components/ScaledCard.svelte';
	import { faDownload, faShareNodes, faRotate, faXmark, faPlus, faTriangleExclamation, faCircleNotch, faHourglassHalf, faCheck } from '@fortawesome/free-solid-svg-icons';
	import { PROVIDER_ICON, PROVIDER_NAME } from '#lib/icons.ts';
	import { PROVIDERS, type Provider, type PublicUser } from '#lib/types.ts';
	import { collectAll, loadCache, saveCache, clearCache, providersToCollect, type CollectState, type ProviderState } from '#lib/collector.ts';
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
	const states = $derived(connected.map((p) => [p, collect[p]] as const));
	const finished = $derived(connected.length > 0 && connected.every((p) => collect[p] && !['loading', 'waiting', 'idle'].includes(collect[p]!.status)));
	const done = $derived(connected.filter((p) => collect[p]?.status === 'done'));
	const nothingLoaded = $derived(finished && done.length === 0);
	const stats = $derived(
		finished && done.length > 0
			? computeStats(
					done.flatMap((p) => collect[p]!.days),
					done.flatMap((p) => collect[p]!.repos),
					{ year, today, privateContributions: done.reduce((t, p) => t + collect[p]!.privateContributions, 0) }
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
		me = ((await res.json()) as { providers: Record<Provider, PublicUser | null> }).providers;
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
			await goto('/');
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
			const filename = `git-wrapped-${year}-${format}.jpg`;
			if (kind === 'share') {
				await shareBlob(blob, filename, `My ${year} in commits: ${stats?.total.toLocaleString('en-US')} and counting.`);
			} else {
				downloadBlob(blob, filename);
			}
		} catch {
			exportError = 'Could not create the image. Try again, or switch browsers if it keeps failing.';
		} finally {
			exporting = null;
		}
	}

	function statusText(s: ProviderState | undefined): string {
		if (!s || s.status === 'loading') {
			return s?.progress.total ? `${s.progress.label} · ${s.progress.done}/${s.progress.total}` : (s?.progress.label ?? 'Starting…');
		}
		if (s.status === 'waiting') {
			return `Rate limited, resuming in ${Math.max(0, Math.ceil(((s.waitUntil ?? now) - now) / 1000))}s`;
		}
		if (s.status === 'reconnect') {
			return 'Session expired. Reconnect to include it.';
		}
		if (s.status === 'error') {
			return 'Could not load this time. Refresh to retry.';
		}
		return `${s.days.reduce((t, d) => t + d.count, 0).toLocaleString('en-US')} commits`;
	}

	onMount(() => {
		shareable = canShareFiles();
		const tick = setInterval(() => (now = Date.now()), 1000);
		loadMe().then(() => {
			if (!connected.length) {
				goto('/');
				return;
			}
			run();
		});
		return () => clearInterval(tick);
	});
</script>

<main class="mx-auto grid min-h-[100dvh] max-w-[1400px] gap-10 px-4 py-8 md:px-10 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-16 lg:py-12">
	<aside class="flex flex-col gap-10 lg:sticky lg:top-12 lg:self-start">
		<header>
			<a href="/" class="font-mono text-sm tracking-[0.14em] uppercase"><span class="text-lime">git wrapped</span> <span class="text-mute">· {year}</span></a>
			<h1 class="mt-4 text-4xl leading-none font-semibold tracking-[-0.04em]">Your year<br />in commits.</h1>
		</header>

		<section aria-labelledby="sources">
			<h2 id="sources" class="font-mono text-xs tracking-[0.14em] text-mute uppercase">Sources</h2>
			<ul class="mt-3 divide-y divide-line border-y border-line">
				{#each PROVIDERS as p (p)}
					{@const s = collect[p]}
					<li class="flex items-center gap-4 py-4">
						<Icon icon={PROVIDER_ICON[p]} class="text-2xl {me?.[p] ? 'text-paper' : 'text-mute'}" />
						<div class="min-w-0 flex-1">
							<div class="font-medium tracking-tight">{PROVIDER_NAME[p]}{#if me?.[p]}<span class="font-normal text-mute">&nbsp;·&nbsp;{me[p]!.login}</span>{/if}</div>
							{#if me?.[p]}
								<div class="flex items-center gap-1.5 font-mono text-xs {s?.status === 'reconnect' || s?.status === 'error' ? 'text-coral' : 'text-mute'}" aria-live="polite">
									{#if !s || s.status === 'loading'}<Icon icon={faCircleNotch} class="animate-spin" />
									{:else if s.status === 'waiting'}<Icon icon={faHourglassHalf} />
									{:else if s.status === 'done'}<Icon icon={faCheck} class="text-lime" />
									{:else}<Icon icon={faTriangleExclamation} />{/if}
									<span class="truncate">{statusText(s)}</span>
								</div>
							{/if}
						</div>
						{#if me?.[p] && s?.status !== 'reconnect'}
							<button type="button" onclick={() => disconnect(p)} class="rounded-full p-2 text-mute transition-colors hover:text-coral" aria-label="Disconnect {PROVIDER_NAME[p]}">
								<Icon icon={faXmark} />
							</button>
						{:else}
							<a href="/auth/{p}/login" data-sveltekit-reload class="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm transition-colors hover:border-lime hover:text-lime">
								<Icon icon={faPlus} class="text-xs" />{me?.[p] ? 'Reconnect' : 'Connect'}
							</a>
						{/if}
					</li>
				{/each}
			</ul>
		</section>

		{#if stats}
			<section aria-labelledby="options" class="flex flex-col gap-6">
				<h2 id="options" class="font-mono text-xs tracking-[0.14em] text-mute uppercase">Card</h2>
				<div class="grid grid-cols-2 rounded-full border border-line p-1 text-sm" role="radiogroup" aria-label="Format">
					{#each [['portrait', 'Portrait · 4:5'], ['landscape', 'Landscape · 16:9']] as [value, label] (value)}
						<button
							type="button"
							role="radio"
							aria-checked={format === value}
							onclick={() => (format = value as CardFormat)}
							class="rounded-full px-3 py-2 transition-colors {format === value ? 'bg-paper font-medium text-ink' : 'text-mute hover:text-paper'}"
						>{label}</button>
					{/each}
				</div>
				{#if hasPrivateRepos}
					<label class="flex cursor-pointer items-center justify-between gap-4 text-sm">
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
						<Icon icon={exporting === 'download' ? faCircleNotch : faDownload} class={exporting === 'download' ? 'animate-spin' : ''} />Download .jpg
					</button>
					{#if shareable}
						<button
							type="button"
							onclick={() => exportCard('share')}
							disabled={!!exporting}
							class="inline-flex items-center justify-center gap-2 rounded-full border border-paper/60 px-5 py-3 font-semibold transition-colors hover:border-lime hover:text-lime disabled:opacity-60"
						>
							<Icon icon={exporting === 'share' ? faCircleNotch : faShareNodes} class={exporting === 'share' ? 'animate-spin' : ''} />Share
						</button>
					{/if}
				</div>
				{#if exportError}<p class="text-sm text-coral" role="alert">{exportError}</p>{/if}
				<button type="button" onclick={() => run(true)} class="inline-flex items-center gap-2 self-start font-mono text-xs text-mute transition-colors hover:text-paper">
					<Icon icon={faRotate} />Refresh data
				</button>
			</section>

			<section class="space-y-2 font-mono text-[11px] leading-relaxed text-mute">
				{#if me?.github}
					<p>GitHub counts public repos only.{#if stats.privateContributions === 0} To add an anonymous private-contribution total, turn on “Include private contributions on my profile” in GitHub settings, then refresh.{/if}</p>
				{/if}
				{#if connected.length > 1}<p>A commit pushed to more than one provider is counted once per provider.</p>{/if}
				<p>Days are in your timezone ({tz}). GitHub days come as GitHub reports them.</p>
			</section>
		{/if}
	</aside>

	<section aria-label="Your card" class="min-w-0 lg:pt-2">
		{#if nothingLoaded}
			<div class="grid aspect-[4/5] max-h-[80dvh] w-full max-w-[640px] place-items-center rounded-[18px] border border-dashed border-coral/50 p-8">
				<div class="max-w-[38ch] text-center">
					<Icon icon={faTriangleExclamation} class="text-3xl text-coral" />
					<p class="mt-4 text-xl font-semibold tracking-tight">Nothing to show yet</p>
					<p class="mt-2 text-sm leading-relaxed text-mute">None of your sources finished loading. Reconnect the ones marked in the list, or refresh to try again.</p>
					<button type="button" onclick={() => run(true)} class="mt-5 inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition-colors hover:border-lime hover:text-lime">
						<Icon icon={faRotate} />Try again
					</button>
				</div>
			</div>
		{:else if stats && user}
			<ScaledCard {...CARD_SIZE[format]} fitViewport>
				<WrapupCard bind:node={cardNode} {stats} {format} {showPrivate} {user} {today} siteUrl={page.url.host} />
			</ScaledCard>
		{:else}
			<div class="grid aspect-[4/5] max-h-[80dvh] w-full max-w-[640px] place-items-center rounded-[18px] border border-dashed border-line">
				<div class="text-center">
					<Icon icon={faCircleNotch} class="animate-spin text-3xl text-lime" />
					<p class="mt-4 font-mono text-sm text-mute">Counting your commits…</p>
					<p class="mt-1 max-w-[34ch] text-xs text-mute/80">Bitbucket and GitLab are read repo by repo, so big accounts can take a minute.</p>
				</div>
			</div>
		{/if}
	</section>
</main>
