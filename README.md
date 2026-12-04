# Git Yearly Wrap-up

Your year in commits across **GitHub**, **GitLab** and **Bitbucket**, from January 1 to today, as a shareable 1080×1350 or 1200×675 JPEG.

It runs on the **Cloudflare Workers free plan**. There's no database: each provider's OAuth token lives in its own AES-GCM-encrypted, HttpOnly cookie for 24 hours.

## What it reads

| Provider                  | Access requested                          | What counts                                                                                                                                                       |
| ------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub                    | `read:user` (profile only)                | Commit contributions in **public** repos. Private work appears only as GitHub's anonymous total, and only if _Include private contributions on my profile_ is on. |
| GitLab (gitlab.com)       | `read_api read_user`                      | Commits you authored (matched by your verified emails) in projects you pushed to this year.                                                                       |
| Bitbucket (bitbucket.org) | Account: read + email, Repositories: read | Commits you authored (account or confirmed email) in every repo of your workspaces.                                                                               |

GitLab and Bitbucket are read repo by repo, in batches of at most 40 API calls and 12 commit pages per Worker request, which keeps each request inside the free plan's 10 ms CPU limit. Bitbucket only scans repos updated this year. If a provider rate-limits, the page waits and resumes.

## Requirements

- Node 26+
- pnpm (the version is pinned in `package.json`)

## Local development

```sh
pnpm install
cp .dev.vars.example .dev.vars   # fill in the values (see below)
pnpm dev                         # http://localhost:5173
```

Set `SESSION_SECRET` to a random string of 32 bytes or more: `openssl rand -base64 32`.

### Create the OAuth apps

Use callback URLs on your own host: `http://localhost:5173` for development and your Workers domain for production. GitHub and Bitbucket allow only one callback per app, so create a separate dev app and production app for each.

**GitHub**: _Settings → Developer settings → OAuth Apps → New OAuth App_

- Authorization callback URL: `https://<host>/auth/github/callback`
- Copy the Client ID and generate a client secret.

**GitLab**: _Preferences → Applications → Add new application_

- Redirect URI: `https://<host>/auth/gitlab/callback` (you can list several, one per line)
- Confidential: **yes**. Scopes: `read_api`, `read_user`.

**Bitbucket**: _Workspace settings → OAuth consumers → Add consumer_

- Callback URL: `https://<host>/auth/bitbucket/callback`
- Leave _This is a private consumer_ **unchecked**.
- Permissions: Account → **Email**, **Read**; Repositories → **Read**.

## Deploy to Cloudflare Workers

```sh
pnpm exec wrangler login
for s in GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET GITLAB_CLIENT_ID GITLAB_CLIENT_SECRET \
         BITBUCKET_CLIENT_ID BITBUCKET_CLIENT_SECRET SESSION_SECRET; do
  pnpm exec wrangler secret put "$s"
done
pnpm run deploy
```

A provider with no client ID configured returns a 503 on sign-in. The other providers keep working.

### Automatic deploys from version tags

`.github/workflows/deploy.yml` deploys whenever a version tag (`v1.2.3`) is pushed. It runs the type check and unit tests first, and refuses to deploy when the tag is not on `main` or does not match `package.json`'s version.

One-time setup:

1. Set the Worker secrets once with `wrangler secret put` (above). Deploys keep them.
2. Create a Cloudflare API token from the **Edit Cloudflare Workers** template.
3. In GitHub, go to _Settings → Environments_, create a `production` environment, and add two secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

To release, merge `release/<version>` into `main` with `package.json` set to that version, then:

```sh
git tag v0.1.0 origin/main
git push origin v0.1.0
```

## Scripts

|                   |                                                                                 |
| ----------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`        | Vite dev server with the Workers runtime                                        |
| `pnpm test`       | Unit tests (Vitest)                                                             |
| `pnpm test:e2e`   | Playwright: renders the card from mocked APIs and checks the exported JPEG size |
| `pnpm check`      | Type-check (svelte-check + wrangler types)                                      |
| `pnpm lint`       | Prettier check and ESLint                                                       |
| `pnpm format`     | Format everything with Prettier                                                 |
| `pnpm preview`    | Production build served locally                                                 |
| `pnpm run deploy` | Build and `wrangler deploy`                                                     |

CI (`.github/workflows/ci.yml`) runs lint, the type check, unit tests, a production build and the Playwright tests on every pull request and push to `develop` and `main`.

## Known limits

- A commit pushed to more than one provider is counted once per provider.
- Bitbucket returns commits in topological order. Paging a repo stops after two consecutive pages with nothing from this year, so a long-lived branch merged late can be undercounted.
- GitHub reports contribution days already bucketed. GitLab and Bitbucket timestamps are bucketed into your browser's timezone.
