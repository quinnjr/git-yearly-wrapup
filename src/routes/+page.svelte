<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import WrapupCard from '#lib/components/WrapupCard.svelte';
	import { CARD_SIZE } from '#lib/card.ts';
	import ScaledCard from '#lib/components/ScaledCard.svelte';
	import Wordmark from '#lib/components/Wordmark.svelte';
	import { faArrowRight, faLock, faEyeSlash, faClock } from '@fortawesome/free-solid-svg-icons';
	import { PROVIDER_ICON, PROVIDER_NAME } from '#lib/icons.ts';
	import { PROVIDERS } from '#lib/types.ts';
	import { demoData } from '#lib/demo.ts';
	import { computeStats } from '#lib/stats.ts';
	import { dayOfYear, localDate } from '#lib/time.ts';

	const today = localDate(new Date().toISOString(), 'UTC');
	const year = Number(today.slice(0, 4));
	const demo = demoData(year, dayOfYear(today));
	const stats = computeStats(demo.days, demo.repos, { year, today, privateContributions: 0 });
	const denied = $derived(page.url.searchParams.get('denied'));

	const PROVIDER_NOTE = {
		github: 'Public repos · profile access only',
		gitlab: 'Read-only API access',
		bitbucket: 'Read-only repository access'
	};
</script>

<div class="mx-auto flex min-h-[100dvh] max-w-[1400px] flex-col px-4 md:px-10">
	<header class="pt-8 lg:pt-10">
		<Wordmark {year} />
	</header>

	<main
		class="grid flex-1 items-center gap-14 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-20"
	>
		<section class="max-w-[620px]">
			<h1 class="text-5xl leading-[0.95] font-semibold tracking-[-0.045em] md:text-7xl">
				Every commit since January&nbsp;1, <span class="text-lime">on one card.</span>
			</h1>
			<p class="mt-6 max-w-[52ch] text-lg leading-relaxed text-mute">
				Connect GitHub, GitLab and Bitbucket. We count your commits across all of them and turn the
				year into an image you can post. Private GitLab and Bitbucket repos count too, and their
				names stay hidden unless you show them.
			</p>

			{#if denied}
				<p
					class="mt-6 rounded-[10px] border border-coral/50 bg-coral/10 px-4 py-3 text-sm text-paper"
					role="status"
				>
					{PROVIDER_NAME[denied as keyof typeof PROVIDER_NAME] ?? 'That provider'} sign-in was cancelled.
					No problem, you can try again or use another provider.
				</p>
			{/if}

			<ul class="mt-10 divide-y divide-line border-y border-line">
				{#each PROVIDERS as p (p)}
					<li>
						<a
							href={resolve('/auth/[provider]/login', { provider: p })}
							data-sveltekit-reload
							class="group flex items-center gap-5 py-5 transition-colors duration-200 hover:text-lime"
						>
							<Icon icon={PROVIDER_ICON[p]} class="text-3xl" />
							<span class="flex-1">
								<span class="block text-xl font-medium tracking-tight">
									Connect {PROVIDER_NAME[p]}
								</span>
								<span class="block font-mono text-xs tracking-wide text-mute">
									{PROVIDER_NOTE[p]}
								</span>
							</span>
							<Icon
								icon={faArrowRight}
								class="text-lg transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-1.5"
							/>
						</a>
					</li>
				{/each}
			</ul>

			<ul
				class="mt-8 grid gap-4 text-sm leading-snug text-mute sm:grid-cols-3"
				aria-label="Privacy"
			>
				<li class="flex gap-2.5">
					<Icon icon={faLock} class="mt-[0.2em] text-coral" />Read-only access. Tokens stay in an
					encrypted cookie.
				</li>
				<li class="flex gap-2.5">
					<Icon icon={faClock} class="mt-[0.2em] text-coral" />Signed out automatically after 24
					hours. Nothing is stored.
				</li>
				<li class="flex gap-2.5">
					<Icon icon={faEyeSlash} class="mt-[0.2em] text-coral" />Private repo names stay hidden on
					the card unless you show them.
				</li>
			</ul>
		</section>

		<section aria-label="Example card" class="relative">
			<div
				class="mb-3 flex items-center justify-between font-mono text-xs tracking-[0.14em] text-mute uppercase"
			>
				<span>Sample card</span><span>1080 × 1350 · jpg</span>
			</div>
			<ScaledCard {...CARD_SIZE.portrait}>
				<WrapupCard
					{stats}
					format="portrait"
					showPrivate={false}
					user={demo.user}
					{today}
					siteUrl={page.url.host}
				/>
			</ScaledCard>
		</section>
	</main>
</div>
