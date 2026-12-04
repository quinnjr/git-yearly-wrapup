# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Any developer: hobbyists, open-source contributors and professionals whose work lives in public or private repos. They arrive near year's end wanting a fun keepsake of their year in commits. They sign in with whichever of GitHub, GitLab and Bitbucket they use, look over their stats, and post the image to social media.

## Product Purpose

Git Yearly Wrap-up turns a developer's commits from January 1 of the current year through today into a "year in commits" infographic, like Spotify Wrapped for commits. The user downloads it as a JPEG or shares it. Success means the result looks good enough that people want to post it.

## Positioning

One wrap-up merged across GitHub, GitLab and Bitbucket together, not one provider's view. It is free, keeps no accounts or history, and never asks for write access.

## Operating Context

- Sign in with any subset of GitHub, GitLab (gitlab.com) and Bitbucket (bitbucket.org) via OAuth. At least one is required, and more can be connected later from the same page.
- The browser drives collection in small batches through Worker endpoints. Collection can take a while for heavy users (Bitbucket's rate limit is the bottleneck), so progress and rate-limit waits are part of the experience.
- The output is posted to X, Bluesky, Mastodon, LinkedIn and Instagram (feed and Stories). The card currently exports as portrait 1080×1350 and landscape 1200×675.

## Capabilities and Constraints

- Covers the current year only (Jan 1 local time through now). No other years or custom ranges.
- Stats are day-granular: no hour-of-day stats.
- Public GitHub repos are counted in full. Private GitHub work appears only as GitHub's anonymous "private contributions" count. GitLab and Bitbucket include the private repos the user can read.
- Private repos show as "Private repo" (lock icon) by default. Real names appear only when the user turns on a toggle.
- Commits mirrored to more than one provider count twice, and a footnote says so.
- Runs on the Cloudflare Workers free plan (50 subrequests and 10 ms CPU per request). The JPEG is rendered client-side, and icons are inline SVG for clean capture.
- Stack: SvelteKit (Svelte 5), Tailwind CSS v4, Font Awesome inline SVG, TypeScript, pnpm.
- Nothing is stored server-side. Tokens live only in encrypted HttpOnly cookies.

## Brand Commitments

- Name: **Git Yearly Wrap-up** (final).
- Voice: playful and celebratory in all copy.

## Evidence on Hand

- Demo data for previews: `src/lib/demo.ts`.
- No testimonials, user counts, press or logos exist. Don't invent any.

## Product Principles

1. Worth posting: a generic, template-looking result is a failure even if it works.
2. Private by default: never expose private repo names or tokens unless the user chooses to.
3. Honest numbers: state limitations (mirrored commits, GitHub private counts) instead of inflating stats.
4. One merged story across every provider the user connects.
