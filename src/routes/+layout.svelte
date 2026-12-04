<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Git Yearly Wrap-up · your year in commits</title>
	<meta
		name="description"
		content="Connect GitHub, GitLab and Bitbucket and get a shareable infographic of your commits since January 1."
	/>
	<meta name="theme-color" content="#0d0f14" />
</svelte:head>

{@render children()}
