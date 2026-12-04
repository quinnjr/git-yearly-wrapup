# Git Yearly Wrap-up — Design

## Intent

A public web app where anyone signs in with GitHub, GitLab and/or Bitbucket and gets a
"year in commits" infographic covering January 1 of the current year through today. They
download it as a `.jpg` or share it to social media. It's a fun, good-looking keepsake
("Spotify Wrapped for commits"). It's free to run because it lives on the Cloudflare Workers
free plan.

## Goals

- Sign in with any subset of GitHub, GitLab (gitlab.com) and Bitbucket (bitbucket.org) via OAuth.
  At least one is required; more can be connected later from the same page.
- Collect the signed-in user's own commits from Jan 1 (local time) through now, across
  every connected provider, and merge them into one set of stats.
- Show an on-page infographic and export it as a JPEG for social media.
- Run entirely on the Cloudflare Workers **free** plan, with no database and no paid bindings.

## Non-goals

- Self-hosted GitLab, GitHub Enterprise and Bitbucket Data Center.
- **Detailed GitHub private-repo data** (user decision: profile-only OAuth access). The app
  never asks for GitHub's `repo` scope, which would grant write access. Public GitHub repos
  are counted in full detail. Private GitHub work appears only as GitHub's anonymous
  "private contributions" count (see Data collection). GitLab and Bitbucket still include
  private repos the user can read, because their scopes are read-only.
- Any year other than the current one, and custom date ranges.
- Deduplicating the same commit pushed to more than one provider (GitHub's API gives
  counts, not SHAs, so it can't be done reliably). Mirrored repos count twice; a small
  footnote on the page says so.
- Storing anything server-side: no accounts, no history, no analytics database.
- Hour-of-day stats. GitHub's contribution API is day-granular, and getting hours would need
  rate-limited commit search. Every stat stays at day granularity for consistency.

## Anti-goals (failure even if it "works")

- Tokens readable by page JavaScript, or logged anywhere.
- Private repository names exposed in a shared image without the user choosing that.
- A Worker request that exceeds the free-plan limits (50 subrequests, 10 ms CPU) and fails
  for a heavy user.
- A generic, template-looking result. It should feel like something you want to post.

## Constraints

- **Runtime:** SvelteKit on `@sveltejs/adapter-cloudflare`, deployed with `wrangler` as a
  Worker with static assets. Free plan: 100k requests/day, **50 subrequests per request**,
  **10 ms CPU per request**.
- **Stack:** Svelte 5 (runes), Tailwind CSS v4 (`@tailwindcss/vite`), Font Awesome via
  `@fortawesome/fontawesome-svg-core` + `free-brands-svg-icons` + `free-solid-svg-icons`,
  rendered as inline SVG (needed for clean image capture). TypeScript.
- **Tooling:** pnpm only. `package.json` `engines.node: ">=26"`. Vitest for unit tests.
- **Secrets** (Worker secrets, `.dev.vars` locally): `GITHUB_CLIENT_ID/SECRET`,
  `GITLAB_CLIENT_ID/SECRET`, `BITBUCKET_CLIENT_ID/SECRET`, `SESSION_SECRET`. `.dev.vars.example`
  is committed; README documents creating each OAuth app and its callback URL.
- **Provider rate limits:** GitHub GraphQL 5,000 points/hr; GitLab 2,000 req/min per user;
  Bitbucket 1,000 req/hr per user. Bitbucket is the bottleneck.

## Approaches considered

1. **Worker proxies all provider calls, in small batches (chosen).** The Worker does OAuth
   and keeps tokens in encrypted HttpOnly cookies. The browser drives collection by calling
   Worker endpoints that each fetch one bounded slice of data. Tokens never reach page
   code. The costs are more Worker requests and a client-side orchestration loop.
2. **Worker does OAuth only; the browser calls provider APIs with the token.** Simplest
   build, with no Worker limits after login. Rejected because the token sits in page memory,
   which is a poor fit for a public site.
3. **Server-side JPEG rendering (Satori/resvg on the Worker).** Rejected: it exceeds the
   10 ms CPU limit on the free plan.

The user picked **1**.

## Design

### Auth and sessions

- Routes: `GET /auth/[provider]/login` → provider authorize URL; `GET /auth/[provider]/callback`
  → code exchange; `POST /auth/[provider]/logout`.
- CSRF: random `state` in a short-lived (10 min) HttpOnly cookie, checked on callback.
  Use PKCE where the provider supports it (GitLab, GitHub).
- Each provider's token set `{access, refresh?, expiresAt?, userId, login, avatarUrl}`
  is AES-GCM encrypted with WebCrypto (key derived from `SESSION_SECRET` via HKDF). It's
  stored in its own cookie, `wr_gh` / `wr_gl` / `wr_bb`: `HttpOnly; Secure; SameSite=Lax;
  Path=/; Max-Age=86400`. A separate cookie per provider keeps each one under 4 KB.
- Refresh: GitLab and Bitbucket access tokens expire after about 2 hours. When a token is
  expired or close to it, the Worker refreshes it with the refresh token and re-sets the
  cookie. GitHub OAuth App tokens don't expire.
- Scopes (read-only, minimal): GitHub `read:user` (profile-only OAuth App, per the
  user's decision; no `repo` scope); GitLab `read_api read_user`; Bitbucket `account email repository`.
- Per-provider requests are serialized by the client (one in flight per provider at a time),
  so GitLab's rotating refresh tokens can't race and invalidate the session.
- `GET /api/me` returns which providers are connected and their login and avatar, never tokens.

### Data collection (batched, client-driven)

Every Worker endpoint makes **≤ 40 subrequests** (headroom under 50) and returns
normalized data plus a `next` cursor. The browser loops until `next` is null and shows
per-provider progress.

Normalized record, shared across providers:

```ts
type DayCount = { date: string /* YYYY-MM-DD local */, repo: RepoRef, count: number };
type RepoRef = { provider: 'github'|'gitlab'|'bitbucket', id: string, name: string,
                 private: boolean, language: string | null };
```

The client sends its IANA timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`)
and the server buckets timestamps into local dates with it. "Jan 1" means Jan 1 00:00 in
that timezone.

- **GitHub:** `POST /api/github/collect`. One GraphQL query on
  `viewer.contributionsCollection(from, to)` → `commitContributionsByRepository(maxRepositories: 100)`
  with each repo's `nameWithOwner`, `isPrivate`, `primaryLanguage` and
  `contributions(first: 100)` nodes `{occurredAt, commitCount}`. It paginates contributions
  per repo when there are more than 100, using a cursor. Also reads
  `totalCommitContributions` as a sanity check. These are GitHub's own "commit
  contributions" (default branch / gh-pages, authored by the user's linked emails), which
  is what GitHub users expect. With only `read:user`, `commitContributionsByRepository`
  covers public repos only. The query also reads `restrictedContributionsCount`. That is
  GitHub's anonymous count of private contributions, and it is non-zero only if the user has
  turned on "Include private contributions on my profile". It covers all contribution types
  (commits, PRs, issues, reviews) and has no dates or repos, so it is **not** merged into
  commit totals, the heatmap, streaks or personas. The card shows it as a separate line
  ("+N private GitHub contributions", lock icon) when it is greater than zero. The UI hints
  at the profile setting when it is zero. **Timezone:** GitHub returns pre-bucketed days
  with no timestamps, so GitHub days are taken as GitHub reports them and are not
  re-bucketed. This is a known, accepted small misalignment with the other providers.
- **GitLab:** `POST /api/gitlab/collect?cursor=`. "Commits" means commits *authored* by the
  user, the same meaning as on the other providers. Push events are not counted directly,
  because `push_data.commit_count` includes other people's commits.
  Phase 1 fetches the user's verified emails (`/user/emails` plus the primary email), then
  discovers candidate projects from `GET /events?action=pushed&after=<Dec 31 prev year>`
  (100 per page) as the set of distinct `project_id`s.
  Phase 2 runs per project: `/projects/:id` (name, visibility), `/projects/:id/languages` (top
  language), then `/projects/:id/repository/commits?all=true&since=<Jan 1>&per_page=100`. It
  pages to the end and keeps commits whose `author_email` is in the user's emails, deduped by
  SHA within the project.
- **Bitbucket:** `POST /api/bitbucket/collect?cursor=`. The cross-workspace
  `GET /2.0/repositories` listing is being retired by Atlassian, so it is not used.
  Phase 1 reads `/2.0/user` and `/2.0/user/emails` (confirmed emails), then
  `/2.0/user/workspaces`, then `/2.0/repositories/{workspace}?pagelen=100` for each workspace.
  The `language` and `is_private` fields come free.
  Phase 2 runs per repo: `/2.0/repositories/{ws}/{slug}/commits?pagelen=100`. A commit is the
  user's if `author.user.uuid` matches, or if the email parsed from `author.raw` is one of
  their confirmed emails. Commits are deduped by hash. Results come back in topological
  order, not date order, so paging stops only after **two consecutive full pages** contain no
  commit dated on or after Jan 1. This is a heuristic; a long-lived branch merged late in the
  year can still be undercounted, and the doc accepts that. The cursor encodes the phase,
  workspace/repo index and page URL.
- **Errors:** a 401 after a refresh attempt marks that provider "reconnect needed" in the UI.
  A 429 returns `retryAfter`, and the client waits (with a visible countdown) and resumes
  from the same cursor. One provider failing never blocks the others.
- **Caching:** the merged result is kept in `sessionStorage` so a page reload doesn't refetch.
  A "Refresh" button clears it.

### Stats (pure functions in `src/lib/stats.ts`, unit-tested)

Computed in the browser from the merged `DayCount[]`:
- total commits; per-provider totals; number of repos
- active days and % of days elapsed
- longest streak and current streak (consecutive active local days)
- busiest single day (date + count); busiest month; busiest weekday
- top 5 repos by commits; top languages by commit share (unknown languages bucketed as "Other")
- full-year daily heatmap grid (Jan 1 → Dec 31, future days dimmed)
- a fun "persona" line chosen by rules (e.g. "Weekend Warrior" if ≥ 35% of commits fall on
  Sat/Sun, "Streak Machine" if longest streak ≥ 30, "Polyglot" if ≥ 5 languages). The
  rule list is the builder's call; it must be deterministic.

### Infographic and export

- A Svelte `<WrapupCard>` component is the single source of truth for both the on-page view
  and the export. Two formats: **Portrait 1080×1350** (Instagram/LinkedIn, default) and
  **Landscape 1200×675** (X/Bluesky). It's rendered at that exact pixel size and scaled to
  fit on screen with a CSS transform.
- Content: avatar(s) + display name, big total-commits number, heatmap, streak / busiest-day
  / busiest-month tiles, top repos, language bar, provider split with brand icons, persona
  line, small site URL footer.
- Private repos show as "Private repo" (lock icon) by default. A toggle reveals real names
  in the user's own image.
- Export: `modern-screenshot` (`domToJpeg`, quality 0.92, scale 1) on the card node.
  Fonts are self-hosted via `@fontsource` so they embed in the capture. Avatars are fetched
  through `GET /api/avatar?provider=` (the Worker proxies the image) so the canvas isn't
  tainted by cross-origin images.
- Share: a "Download .jpg" button always. A "Share…" button using `navigator.share({files})`
  appears when `navigator.canShare` supports files (mostly mobile).
- Visual direction: dark, high-contrast, a neon gradient accent, chunky display type for the
  big numbers.
- Typography (user decision: a techy grotesque): **Space Grotesk** (`@fontsource-variable/space-grotesk`)
  for all UI and card text, with tight tracking and weight 700 for the big numbers.
  **Space Mono** (`@fontsource/space-mono`) for small labels, dates and counts in the
  heatmap legend and tiles. Both are self-hosted (see Export). The exact palette is the
  builder's call within the direction above.

### Pages

- `/`: landing page. Headline, sample card preview, three "Connect" buttons with brand icons.
- `/wrapup`: connected-provider chips (connect more / disconnect), collection progress,
  then the card with format toggle, private-names toggle, Download and Share.

## Left to the builder

- Exact palette, layout of the card, and the persona rule list.
- Batch sizes per endpoint (keeping each request ≤ 40 subrequests).
- Component breakdown and file layout beyond what's named above.
- Test coverage beyond the required unit tests for: stats functions, each provider's
  normalizer (fixture JSON → `DayCount[]`), timezone bucketing, and cookie encrypt/decrypt.
