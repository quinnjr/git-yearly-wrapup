import type { CollectResponse, RepoRef } from '../../types';
import { isInYear, localDate, yearStartIso } from '../../time';
import { authHeaders } from '../oauth';
import { ProviderError, providerJson } from '../budget';
import { decodeCursor, encodeCursor, type CollectCtx } from './ctx';
import { DayAccumulator, emailFromRaw, fetchOptional } from './aggregate';

const API = 'https://api.bitbucket.org/2.0';

interface RepoEntry {
	/** workspace/slug */
	n: string;
	/** uuid */
	u: string;
}

interface Cursor {
	phase: 'workspaces' | 'repos' | 'commits';
	/** page number for workspace / repo listings */
	page: number;
	workspaces: string[];
	wi: number;
	repos: RepoEntry[];
	ri: number;
	/** Bitbucket's opaque `page` token for the next commits page; null = first page */
	commitsPage: string | null;
	/** consecutive commit pages with nothing dated in this year */
	oldPages: number;
}

interface Paged<T> {
	values: T[];
	next?: string;
}

const LANGUAGE_NAMES: Record<string, string> = {
	javascript: 'JavaScript',
	typescript: 'TypeScript',
	php: 'PHP',
	html: 'HTML',
	css: 'CSS',
	'c#': 'C#',
	'c++': 'C++',
	sql: 'SQL',
	html5: 'HTML'
};

export function prettyLanguage(lang: string | null | undefined): string | null {
	if (!lang) {
		return null;
	}
	return LANGUAGE_NAMES[lang.toLowerCase()] ?? lang.charAt(0).toUpperCase() + lang.slice(1);
}

const SAFE_SEGMENT = /^(?!\.+$)[A-Za-z0-9._{}-]+$/;
/** Cap parsed commit pages per Worker request to stay inside the free plan's 10 ms CPU. */
const MAX_COMMIT_PAGES = 12;
const COMMIT_FIELDS = 'next,values.hash,values.date,values.author.raw,values.author.user.uuid';
const REPO_FIELDS = 'next,values.uuid,values.full_name,values.is_private,values.language';

function repoPath(fullName: string): string | null {
	const parts = fullName.split('/');
	if (parts.length !== 2 || !parts.every((p) => SAFE_SEGMENT.test(p))) {
		return null;
	}
	return parts.map(encodeURIComponent).join('/');
}

function validCursor(c: Cursor | null): c is Cursor {
	return (
		!!c &&
		['workspaces', 'repos', 'commits'].includes(c.phase) &&
		[c.page, c.wi, c.ri, c.oldPages].every(Number.isInteger) &&
		Array.isArray(c.workspaces) &&
		c.workspaces.every((w) => typeof w === 'string' && SAFE_SEGMENT.test(w)) &&
		Array.isArray(c.repos) &&
		c.repos.every(
			(r) => typeof r?.n === 'string' && typeof r?.u === 'string' && repoPath(r.n) !== null
		) &&
		(c.commitsPage === null ||
			(typeof c.commitsPage === 'string' && /^[A-Za-z0-9._%-]+$/.test(c.commitsPage)))
	);
}

/** The `page` query value from a Bitbucket `next` URL (never the URL itself). */
function pageToken(next: string | undefined): string | null {
	if (!next) {
		return null;
	}
	try {
		return new URL(next).searchParams.get('page');
	} catch {
		return null;
	}
}

async function confirmedEmails(
	ctx: CollectCtx,
	headers: Record<string, string>
): Promise<Set<string>> {
	const res = await providerJson<Paged<{ email: string; is_confirmed: boolean }>>(
		await ctx.fetch(`${API}/user/emails?pagelen=100`, { headers })
	);
	return new Set(res.values.filter((e) => e.is_confirmed).map((e) => e.email.toLowerCase()));
}

export async function collectBitbucket(ctx: CollectCtx): Promise<CollectResponse> {
	const headers = authHeaders(ctx.token);
	const decoded = decodeCursor<Cursor>(ctx.cursor);
	const c: Cursor = validCursor(decoded)
		? decoded
		: {
				phase: 'workspaces',
				page: 1,
				workspaces: [],
				wi: 0,
				repos: [],
				ri: 0,
				commitsPage: null,
				oldPages: 0
			};
	const yearStart = Date.parse(yearStartIso(ctx.year, ctx.tz));
	const emails = await confirmedEmails(ctx, headers);
	const acc = new DayAccumulator();
	const repos: RepoRef[] = [];
	const seen = new Set<string>();
	const knownRepos = new Set(c.repos.map((r) => r.u));
	const updatedSince = encodeURIComponent(`updated_on>=${new Date(yearStart).toISOString()}`);
	let progressed = false;
	let retryAfter: number | undefined;
	let commitPages = 0;

	try {
		while (ctx.remaining() >= 3 && commitPages < MAX_COMMIT_PAGES) {
			if (c.phase === 'workspaces') {
				const res = await providerJson<Paged<{ workspace?: { slug: string }; slug?: string }>>(
					await ctx.fetch(`${API}/user/workspaces?pagelen=100&page=${c.page}`, { headers })
				);
				for (const v of res.values) {
					const slug = v.workspace?.slug ?? v.slug;
					if (slug && SAFE_SEGMENT.test(slug) && !c.workspaces.includes(slug)) {
						c.workspaces.push(slug);
					}
				}
				if (res.next) {
					c.page++;
				} else {
					c.phase = 'repos';
					c.page = 1;
				}
				progressed = true;
				continue;
			}
			if (c.phase === 'repos') {
				if (c.wi >= c.workspaces.length) {
					c.phase = 'commits';
					continue;
				}
				const ws = encodeURIComponent(c.workspaces[c.wi]);
				const res = await fetchOptional<
					Paged<{ uuid: string; full_name: string; is_private: boolean; language: string }>
				>(
					ctx.fetch,
					`${API}/repositories/${ws}?pagelen=100&page=${c.page}&q=${updatedSince}&fields=${REPO_FIELDS}`,
					headers
				);
				for (const r of res?.data.values ?? []) {
					if (repoPath(r.full_name) && !knownRepos.has(r.uuid)) {
						knownRepos.add(r.uuid);
						c.repos.push({ n: r.full_name, u: r.uuid });
						repos.push({
							key: `bitbucket:${r.uuid}`,
							provider: 'bitbucket',
							name: r.full_name,
							private: r.is_private,
							language: prettyLanguage(r.language)
						});
					}
				}
				if (res?.data.next) {
					c.page++;
				} else {
					c.wi++;
					c.page = 1;
				}
				progressed = true;
				continue;
			}
			if (c.ri >= c.repos.length) {
				break;
			}
			const repo = c.repos[c.ri];
			commitPages++;
			const pageParam = c.commitsPage ? `&page=${encodeURIComponent(c.commitsPage)}` : '';
			const res = await fetchOptional<
				Paged<{ hash: string; date: string; author: { raw: string; user?: { uuid: string } } }>
			>(
				ctx.fetch,
				`${API}/repositories/${repoPath(repo.n)}/commits?pagelen=100&fields=${COMMIT_FIELDS}${pageParam}`,
				headers
			);
			let anyThisYear = false;
			for (const commit of res?.data.values ?? []) {
				if (Date.parse(commit.date) < yearStart) {
					continue;
				}
				anyThisYear = true;
				const isMine =
					commit.author?.user?.uuid === ctx.user.id ||
					emails.has(emailFromRaw(commit.author?.raw ?? '') ?? '');
				const key = `${repo.u}:${commit.hash}`;
				if (!isMine || seen.has(key)) {
					continue;
				}
				const date = localDate(commit.date, ctx.tz);
				if (isInYear(date, ctx.year)) {
					seen.add(key);
					acc.add(date, `bitbucket:${repo.u}`);
				}
			}
			c.oldPages = anyThisYear ? 0 : c.oldPages + 1;
			const next = pageToken(res?.data.next);
			if (next && c.oldPages < 2) {
				c.commitsPage = next;
			} else {
				c.ri++;
				c.commitsPage = null;
				c.oldPages = 0;
			}
			progressed = true;
		}
	} catch (e) {
		if (e instanceof ProviderError && e.status === 429 && (progressed || repos.length > 0)) {
			retryAfter = e.retryAfter;
		} else {
			throw e;
		}
	}
	const done = retryAfter === undefined && c.phase === 'commits' && c.ri >= c.repos.length;
	return {
		days: acc.toDays(),
		repos,
		retryAfter,
		next: done ? null : encodeCursor(c),
		progress: {
			done: c.ri,
			total: c.phase === 'commits' ? c.repos.length : null,
			label:
				c.phase === 'commits'
					? `Reading commits in ${c.repos.length} repos`
					: 'Finding your repositories…'
		}
	};
}
