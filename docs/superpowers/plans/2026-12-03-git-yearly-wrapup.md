# Git Yearly Wrap-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A SvelteKit app on the Cloudflare Workers free plan. Users sign in with GitHub, GitLab and Bitbucket; it collects their commits from Jan 1 to today and exports a social-media infographic as a JPEG.

**Architecture:** The Worker does OAuth and keeps per-provider tokens in AES-GCM-sealed HttpOnly cookies. Per-provider `collect` endpoints each return one bounded slice of normalized data plus a cursor (≤ 40 subrequests per call). The browser loops over the cursors, computes stats with pure functions, renders a fixed-size Svelte card, and captures it with `modern-screenshot`.

**Tech Stack:** Svelte 5, SvelteKit 3, `@sveltejs/adapter-cloudflare`, wrangler 4, Tailwind CSS 4 (`@tailwindcss/vite`), Font Awesome 7 SVG core, `modern-screenshot`, `@fontsource-variable/space-grotesk`, `@fontsource/space-mono`, Vitest, TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-03-git-yearly-wrapup-design.md`

## Global Constraints

- pnpm only; `package.json` `engines.node: ">=26"`.
- Free Workers plan: ≤ 40 subrequests per Worker request (enforced by `budgetFetch`); no server-side image rendering; no KV, D1 or DB.
- Scopes: GitHub `read:user`; GitLab `read_api read_user`; Bitbucket `account email repository`.
- Cookies `wr_gh` / `wr_gl` / `wr_bb`: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=86400`. OAuth state cookie `wr_oauth_<p>`: Max-Age=600.
- Tokens are never returned in any response body and never logged.
- Card sizes: portrait 1080×1350 (default) and landscape 1200×675. JPEG quality 0.92.
- Fonts: Space Grotesk (UI and card), Space Mono (labels, dates, small counts). Both self-hosted.
- Private repo names render as "Private repo" by default.
- Braces on every `if` / `else` / loop body.

## Review Focus

1. **A user with zero commits this year, or with one provider connected and empty.** Stats must not divide by zero or crash, and the card shows a friendly empty state. Test: `computeStats([], …)` in Task 6.
2. **A provider token revoked or expired mid-collection.** That provider shows "reconnect" and the others still finish. Test: orchestrator in Task 7.
3. **A 429 from Bitbucket after ~1000 requests.** The client waits for `retryAfter` and resumes from the same cursor without double-counting. Test: orchestrator in Task 7.
4. **A tampered or garbage cookie.** `unseal` returns null, which counts as logged out, never a 500. Test: Task 2.
5. **A timezone east of UTC (e.g. Pacific/Auckland).** A commit at 2026-01-01T00:30+13:00 counts as Jan 1, and a 2025-12-31 commit in that timezone is excluded. Test: Task 3.

---

## File structure

```
src/lib/types.ts                    shared types (Task 3)
src/lib/time.ts                     tz date bucketing (Task 3)
src/lib/server/crypto.ts            seal/unseal (Task 2)
src/lib/server/session.ts           cookie read/write + refresh (Task 2)
src/lib/server/oauth.ts             provider OAuth configs, PKCE (Task 2)
src/lib/server/budget.ts            budgetFetch + ProviderError (Task 3)
src/lib/server/collect/github.ts    (Task 4)
src/lib/server/collect/gitlab.ts    (Task 5)
src/lib/server/collect/bitbucket.ts (Task 5)
src/lib/stats.ts                    (Task 6)
src/lib/collector.ts                client orchestrator (Task 7)
src/routes/auth/[provider]/{login,callback,logout}/+server.ts (Task 2)
src/routes/api/me/+server.ts, api/[provider]/collect/+server.ts, api/avatar/+server.ts (Tasks 2, 4)
src/lib/components/*.svelte, src/routes/+page.svelte, src/routes/wrapup/+page.svelte (Task 8)
tests/fixtures/*.json, src/**/*.test.ts
```

### Task 1: Scaffold

**Files:** project root (`package.json`, `svelte.config.js`, `vite.config.ts`, `wrangler.jsonc`, `src/app.css`, `src/app.html`, `.dev.vars.example`)

- [ ] Step 1: Scaffold SvelteKit + TypeScript + Tailwind 4 + Vitest with `pnpm dlx sv create` into the worktree, keeping the existing `package.json` name and `packageManager`. Add `engines.node ">=26"`.
- [ ] Step 2: Add the Cloudflare adapter, `wrangler.jsonc` (`main: .svelte-kit/cloudflare/_worker.js`, assets binding, `compatibility_flags: ["nodejs_compat"]`), FA packages, fonts and `modern-screenshot`.
- [ ] Step 3: `src/app.css` imports Tailwind and the fonts, and defines `--font-sans: "Space Grotesk Variable"` and `--font-mono: "Space Mono"` in `@theme`.
- [ ] Step 4: Verify `pnpm build` and `pnpm test` pass. Commit.

### Task 2: Sessions, crypto, OAuth routes

**Interfaces:**

- `seal(data: unknown, secret: string): Promise<string>`; `unseal<T>(token: string, secret: string): Promise<T | null>`. AES-GCM with an HKDF-derived key; base64url `iv.ciphertext`.
- `type TokenSet = { access: string; refresh?: string; expiresAt?: number; user: { id: string; login: string; name: string; avatarUrl: string; emails?: string[] } }`
- `PROVIDERS: Record<Provider, OAuthConfig>`; `authorizeUrl(p, {state, challenge, redirectUri, clientId})`; `exchangeCode(p, code, verifier, env, fetch): Promise<TokenSet>`; `refreshToken(p, set, env, fetch): Promise<TokenSet>`; `fetchUser(p, access, fetch)`.
- `getTokens(event, p): Promise<TokenSet | null>` refreshes when `expiresAt - now < 120s` and re-sets the cookie. `setTokens(event, p, set)`, `clearTokens(event, p)`.
- `GET /api/me` → `{ providers: { [p]: { login, name, avatarUrl } | null } }`.

- [ ] Test `crypto.test.ts`: round-trip; tampered ciphertext → null; wrong secret → null; garbage string → null.
- [ ] Test `oauth.test.ts`: `authorizeUrl('github')` contains `scope=read%3Auser`, `state` and `code_challenge_method=S256`; Bitbucket authorize URL has no PKCE parameters; `needsRefresh` is true at 60 s to expiry and false at 10 min.
- [ ] Implement; add the login, callback and logout routes. A callback whose state doesn't match → 400. Commit.

### Task 3: Types, time, budget

**Interfaces:**

- `types.ts`: `Provider`; `RepoRef { key: string /* "<p>:<id>" */; provider; name; private: boolean; language: string | null }`; `DayCount { date: string; repo: string /* RepoRef.key */; count: number }`; `CollectResponse { days: DayCount[]; repos: RepoRef[]; privateContributions?: number; next: string | null; progress: { done: number; total: number | null; label: string } }`.
- `time.ts`: `localDate(iso: string, tz: string): string` (YYYY-MM-DD); `yearStartIso(year: number, tz: string): string` (UTC instant of Jan 1 00:00 in tz); `isInYear(date: string, year: number): boolean`.
- `budget.ts`: `budgetFetch(f: typeof fetch, max = 40) => { fetch; remaining(): number }`, which throws `BudgetExceeded` past `max`. `class ProviderError { status: 401 | 429 | 502; retryAfter?: number }`. `providerJson<T>(res): Promise<T>` maps 401/403 → 401 and 429 → 429 with retryAfter from the `Retry-After` header (default 60).
- [ ] Tests: the Review Focus #5 cases; Auckland `yearStartIso(2026)` = `2025-12-31T11:00:00.000Z`; budget throws on the 41st call.
- [ ] Implement with `Intl.DateTimeFormat` (no date library). Commit.

### Task 4: GitHub collector + collect endpoint

**Interfaces:** `collectGithub(ctx: CollectCtx): Promise<CollectResponse>`, where `CollectCtx = { token: string; user: TokenSet['user']; tz: string; year: number; now: Date; cursor: string | null; fetch: typeof fetch }`. `normalizeGithub(json): { days; repos; privateContributions; nextRepoCursor }`.
`POST /api/[provider]/collect` body `{ cursor, tz }` → `CollectResponse`. 401 → `{ error: 'reconnect' }` with status 401; 429 → `{ error: 'rate_limited', retryAfter }` with status 429.

- [ ] Fixture `tests/fixtures/github-contributions.json`; test: 2 repos → correct `days` and `repos`; `privateContributions` = `restrictedContributionsCount`; GitHub dates are used verbatim.
- [ ] Implement. The query uses `contributionsCollection(from, to)`, `totalCommitContributions`, `restrictedContributionsCount` and `commitContributionsByRepository(maxRepositories: 100)`. Commit.

### Task 5: GitLab and Bitbucket collectors

**Interfaces:** `collectGitlab(ctx)` and `collectBitbucket(ctx)`, both `Promise<CollectResponse>`. The cursor is base64url JSON `{ phase, … }`. Each call stops issuing new work when `remaining() < 3` and returns `next`.

- [ ] GitLab tests (mocked fetch): project discovery dedupes project IDs from events; commits by other authors are excluded; duplicate SHAs (with `all=true`) count once; a 2-call run resumes correctly from the cursor.
- [ ] Bitbucket tests: author matched by uuid **or** email in `author.raw`; stops after 2 consecutive full pages with nothing ≥ Jan 1; a page mixing old and new dates keeps paging; workspaces → repos phase.
- [ ] Implement per spec. Commit.

### Task 6: Stats

**Interfaces:** `computeStats(days: DayCount[], repos: RepoRef[], opts: { year: number; today: string /* YYYY-MM-DD */; privateContributions: number }): Stats`, where `Stats = { total; byProvider: Record<Provider, number>; repoCount; activeDays; elapsedDays; activePct; longestStreak; currentStreak; busiestDay: { date; count } | null; busiestMonth: { month: number; count } | null; busiestWeekday: { weekday: number; count } | null; topRepos: { repo: RepoRef; count }[] /* max 5 */; languages: { name; count; pct }[] /* top 5 + Other */; heatmap: number[] /* index 0 = Jan 1, length = days in year */; persona: { title; blurb }; privateContributions }`.

- [ ] Tests: empty input (Review Focus #1); streaks across a month boundary; current streak counts if today **or** yesterday is active; same day across providers sums; persona rules are deterministic.
- [ ] Implement. Commit.

### Task 7: Client orchestrator

**Interfaces:** `collectAll(providers: Provider[], opts: { tz; fetch?; onUpdate(state: CollectState): void; sleep?(ms) }): Promise<CollectState>`, where `CollectState = { [p]: { status: 'idle'|'loading'|'waiting'|'done'|'reconnect'|'error'; progress; waitUntil?: number; days; repos; privateContributions } }`. Providers run in parallel with each other, with requests serialized within each provider. Caches the result to `sessionStorage` key `wr_cache_<year>`.

- [ ] Tests: Review Focus #2 and #3 with a mocked fetch and fake sleep.
- [ ] Implement. Commit.

### Task 8: UI, card, export

- [ ] `/`: landing page with headline, sample card (static demo stats) and Connect buttons (FA brand icons).
- [ ] `/wrapup`: provider chips (connect / disconnect), progress per provider, `<WrapupCard stats format showPrivateNames user>`, format toggle, private toggle, Download and Share.
- [ ] `WrapupCard.svelte` at exact pixel sizes; `Heatmap.svelte`; an `Icon.svelte` wrapper rendering FA `icon()` abstract SVG.
- [ ] `GET /api/avatar?provider=` proxies the stored user's avatar (same origin). The export uses `domToJpeg(node, { quality: 0.92, width, height })`.
- [ ] Verify: `pnpm build`, `pnpm check`, and a manual run with `wrangler dev`. Commit.

### Task 9: Docs and deploy readiness

- [ ] README: OAuth app setup for each provider (callback `https://<host>/auth/<p>/callback`), `wrangler secret put` for each secret, `pnpm dev` / `pnpm run deploy`.
- [ ] `pnpm exec wrangler deploy --dry-run` succeeds. Commit.
