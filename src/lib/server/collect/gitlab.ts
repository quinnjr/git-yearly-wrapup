import type { CollectResponse, RepoRef } from '../../types';
import { isInYear, localDate, yearStartIso } from '../../time';
import { authHeaders } from '../oauth';
import { ProviderError, providerJson } from '../budget';
import { decodeCursor, encodeCursor, type CollectCtx } from './ctx';
import { DayAccumulator, fetchOptional } from './aggregate';

const API = 'https://gitlab.com/api/v4';
/** GitLab has no field selection; cap parsed commit pages per Worker request to stay inside 10 ms CPU. */
const MAX_COMMIT_PAGES = 12;

interface Cursor {
	phase: 'events' | 'projects';
	eventsPage: number;
	projectIds: number[];
	/** index into projectIds */
	pi: number;
	commitsPage: number;
}

interface GlCommit {
	id: string;
	author_email: string | null;
	authored_date: string;
}

function validCursor(c: Cursor | null): c is Cursor {
	return (
		!!c &&
		(c.phase === 'events' || c.phase === 'projects') &&
		Number.isInteger(c.eventsPage) &&
		Number.isInteger(c.pi) &&
		Number.isInteger(c.commitsPage) &&
		Array.isArray(c.projectIds) &&
		c.projectIds.every((id) => Number.isInteger(id))
	);
}

async function userEmails(ctx: CollectCtx, headers: Record<string, string>): Promise<Set<string>> {
	const u = await providerJson<{ email?: string; commit_email?: string; public_email?: string }>(
		await ctx.fetch(`${API}/user`, { headers })
	);
	const extra = await providerJson<{ email: string; confirmed_at: string | null }[]>(
		await ctx.fetch(`${API}/user/emails`, { headers })
	);
	const all = [
		u.email,
		u.commit_email,
		u.public_email,
		`${ctx.user.id}-${ctx.user.login}@users.noreply.gitlab.com`,
		...extra.filter((e) => e.confirmed_at).map((e) => e.email)
	];
	return new Set(all.filter((e): e is string => !!e).map((e) => e.toLowerCase()));
}

function topLanguage(langs: Record<string, number>): string | null {
	let best: string | null = null;
	for (const [name, pct] of Object.entries(langs)) {
		if (best === null || pct > langs[best]) {
			best = name;
		}
	}
	return best;
}

export async function collectGitlab(ctx: CollectCtx): Promise<CollectResponse> {
	const headers = authHeaders(ctx.token);
	const decoded = decodeCursor<Cursor>(ctx.cursor);
	const c: Cursor = validCursor(decoded)
		? decoded
		: { phase: 'events', eventsPage: 1, projectIds: [], pi: 0, commitsPage: 1 };
	const since = yearStartIso(ctx.year, ctx.tz);
	const emails = await userEmails(ctx, headers);
	const acc = new DayAccumulator();
	const repos: RepoRef[] = [];
	const seen = new Set<string>();
	const knownProjects = new Set(c.projectIds);
	let commitPages = 0;
	let progressed = false;
	let retryAfter: number | undefined;

	try {
		while (ctx.remaining() >= 3 && commitPages < MAX_COMMIT_PAGES) {
			if (c.phase === 'events') {
				const res = await ctx.fetch(
					`${API}/events?action=pushed&after=${ctx.year - 1}-12-30&per_page=100&page=${c.eventsPage}`,
					{ headers }
				);
				for (const e of await providerJson<{ project_id: number | null }[]>(res)) {
					if (typeof e.project_id === 'number' && !knownProjects.has(e.project_id)) {
						knownProjects.add(e.project_id);
						c.projectIds.push(e.project_id);
					}
				}
				const next = Number(res.headers.get('x-next-page'));
				if (next > 0) {
					c.eventsPage = next;
				} else {
					c.phase = 'projects';
				}
				progressed = true;
				continue;
			}
			if (c.pi >= c.projectIds.length) {
				break;
			}
			const id = c.projectIds[c.pi];
			if (c.commitsPage === 1) {
				const project = await fetchOptional<{ path_with_namespace: string; visibility: string }>(
					ctx.fetch,
					`${API}/projects/${id}`,
					headers
				);
				if (!project) {
					c.pi++;
					progressed = true;
					continue;
				}
				const langs = await fetchOptional<Record<string, number>>(
					ctx.fetch,
					`${API}/projects/${id}/languages`,
					headers
				);
				repos.push({
					key: `gitlab:${id}`,
					provider: 'gitlab',
					name: project.data.path_with_namespace,
					private: project.data.visibility !== 'public',
					language: langs ? topLanguage(langs.data) : null
				});
			}
			commitPages++;
			const page = await fetchOptional<GlCommit[]>(
				ctx.fetch,
				`${API}/projects/${id}/repository/commits?all=true&since=${encodeURIComponent(since)}&per_page=100&page=${c.commitsPage}`,
				headers
			);
			for (const commit of page?.data ?? []) {
				const key = `${id}:${commit.id}`;
				if (seen.has(key) || !emails.has((commit.author_email ?? '').toLowerCase())) {
					continue;
				}
				const date = localDate(commit.authored_date, ctx.tz);
				if (isInYear(date, ctx.year)) {
					seen.add(key);
					acc.add(date, `gitlab:${id}`);
				}
			}
			const next = Number(page?.res.headers.get('x-next-page'));
			if (next > 0) {
				c.commitsPage = next;
			} else {
				c.pi++;
				c.commitsPage = 1;
			}
			progressed = true;
		}
	} catch (e) {
		if (e instanceof ProviderError && e.status === 429 && progressed) {
			retryAfter = e.retryAfter;
		} else {
			throw e;
		}
	}
	const done = retryAfter === undefined && c.phase === 'projects' && c.pi >= c.projectIds.length;
	return {
		days: acc.toDays(),
		repos,
		retryAfter,
		next: done ? null : encodeCursor(c),
		progress: {
			done: c.pi,
			total: c.phase === 'projects' ? c.projectIds.length : null,
			label:
				c.phase === 'events'
					? 'Finding projects you pushed to…'
					: `Reading commits in ${c.projectIds.length} projects`
		}
	};
}
