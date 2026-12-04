import { describe, it, expect } from 'vitest';
import { collectGitlab } from './gitlab';
import { budgetFetch } from '../budget';
import { routeFetch, withHeaders } from './testing';
import type { CollectResponse } from '../../types';

const user = { id: '7', login: 'dev', name: 'Dev', avatarUrl: '' };
const now = new Date('2026-06-01T00:00:00Z');

function gitlabApi(commitsByProject: Record<number, unknown[][]>) {
	return routeFetch((u) => {
		const p = u.pathname.replace('/api/v4', '');
		if (p === '/user') {
			return { email: 'dev@example.com', commit_email: 'Dev@Work.example' };
		}
		if (p === '/user/emails') {
			return [{ email: 'alt@example.com', confirmed_at: '2020-01-01' }];
		}
		if (p === '/events') {
			const page = Number(u.searchParams.get('page'));
			if (page === 1) {
				return withHeaders([{ project_id: 1 }, { project_id: 2 }, { project_id: 1 }], {
					'x-next-page': '2'
				});
			}
			return withHeaders([{ project_id: 2 }], { 'x-next-page': '' });
		}
		const m = p.match(/^\/projects\/(\d+)(\/languages|\/repository\/commits)?$/);
		if (m) {
			const id = Number(m[1]);
			if (!m[2]) {
				return {
					id,
					path_with_namespace: `grp/p${id}`,
					visibility: id === 2 ? 'private' : 'public'
				};
			}
			if (m[2] === '/languages') {
				return { TypeScript: 70.1, CSS: 29.9 };
			}
			const pages = commitsByProject[id] ?? [[]];
			const page = Number(u.searchParams.get('page'));
			expect(u.searchParams.get('all')).toBe('true');
			expect(u.searchParams.get('since')).toBe('2026-01-01T00:00:00.000Z');
			return withHeaders(pages[page - 1] ?? [], {
				'x-next-page': page < pages.length ? String(page + 1) : ''
			});
		}
		return undefined;
	});
}

const c = (id: string, email: string, date: string) => ({
	id,
	author_email: email,
	authored_date: date
});

async function runAll(f: typeof fetch, max = 40): Promise<CollectResponse[]> {
	const out: CollectResponse[] = [];
	let cursor: string | null = null;
	for (let i = 0; i < 50; i++) {
		const b = budgetFetch(f, max);
		const r = await collectGitlab({
			token: 't',
			user,
			tz: 'UTC',
			year: 2026,
			now,
			cursor,
			fetch: b.fetch,
			remaining: b.remaining
		});
		out.push(r);
		cursor = r.next;
		if (!cursor) {
			break;
		}
	}
	return out;
}

describe('collectGitlab', () => {
	it("discovers distinct projects from push events and counts only the user's authored commits", async () => {
		const api = gitlabApi({
			1: [
				[
					c('a', 'dev@example.com', '2026-02-01T10:00:00Z'),
					c('b', 'someone@else.com', '2026-02-01T11:00:00Z'),
					c('c', 'dev@work.example', '2026-02-01T12:00:00Z')
				]
			],
			2: [[c('d', 'alt@example.com', '2026-03-05T10:00:00Z')]]
		});
		const all = await runAll(api.fetch);
		const days = all.flatMap((r) => r.days);
		const repos = all.flatMap((r) => r.repos);
		expect(days).toEqual([
			{ date: '2026-02-01', repo: 'gitlab:1', count: 2 },
			{ date: '2026-03-05', repo: 'gitlab:2', count: 1 }
		]);
		expect(repos).toEqual([
			{
				key: 'gitlab:1',
				provider: 'gitlab',
				name: 'grp/p1',
				private: false,
				language: 'TypeScript'
			},
			{ key: 'gitlab:2', provider: 'gitlab', name: 'grp/p2', private: true, language: 'TypeScript' }
		]);
	});

	it('counts a duplicate SHA once', async () => {
		const api = gitlabApi({
			1: [
				[c('a', 'dev@example.com', '2026-02-01T10:00:00Z')],
				[c('a', 'dev@example.com', '2026-02-01T10:00:00Z')]
			]
		});
		const days = (await runAll(api.fetch)).flatMap((r) => r.days);
		expect(days.reduce((s, d) => s + d.count, 0)).toBe(1);
	});

	it('resumes correctly across calls when the budget is tiny', async () => {
		const api = gitlabApi({
			1: [
				[c('a', 'dev@example.com', '2026-02-01T10:00:00Z')],
				[c('b', 'dev@example.com', '2026-02-02T10:00:00Z')]
			],
			2: [[c('d', 'alt@example.com', '2026-03-05T10:00:00Z')]]
		});
		const all = await runAll(api.fetch, 6);
		expect(all.length).toBeGreaterThan(1);
		const total = all.flatMap((r) => r.days).reduce((s, d) => s + d.count, 0);
		expect(total).toBe(3);
		expect(all.at(-1)!.next).toBeNull();
	});

	it('skips a project that returns 404 instead of failing', async () => {
		const base = gitlabApi({ 1: [[c('a', 'dev@example.com', '2026-02-01T10:00:00Z')]] });
		const f = (async (input: string) => {
			if (String(input).includes('/projects/2')) {
				return new Response('', { status: 404 });
			}
			return base.fetch(input);
		}) as unknown as typeof fetch;
		const all = await runAll(f);
		expect(all.flatMap((r) => r.repos).map((r) => r.key)).toEqual(['gitlab:1']);
	});
});

describe('collectGitlab review fixes', () => {
	it('caps commit pages per request so one request cannot blow the CPU budget (#1)', async () => {
		const pages = Array.from({ length: 30 }, (_, i) => [
			c(`s${i}`, 'dev@example.com', '2026-02-01T10:00:00Z')
		]);
		const api = gitlabApi({ 1: pages });
		const b = budgetFetch(api.fetch, 40);
		await collectGitlab({
			token: 't',
			user,
			tz: 'UTC',
			year: 2026,
			now,
			cursor: null,
			fetch: b.fetch,
			remaining: b.remaining
		});
		expect(api.calls.filter((x) => x.includes('/repository/commits')).length).toBeLessThanOrEqual(
			12
		);
	});

	it('returns finished work with retryAfter when rate limited mid-request (#10)', async () => {
		const api = gitlabApi({
			1: [[c('a', 'dev@example.com', '2026-02-01T10:00:00Z')]],
			2: [[c('d', 'alt@example.com', '2026-03-05T10:00:00Z')]]
		});
		let limited = false;
		const f = (async (input: string) => {
			if (String(input).includes('/projects/2') && !limited) {
				limited = true;
				return new Response('', { status: 429, headers: { 'Retry-After': '5' } });
			}
			return api.fetch(input);
		}) as unknown as typeof fetch;
		const all: Awaited<ReturnType<typeof collectGitlab>>[] = [];
		let cursor: string | null = null;
		for (let i = 0; i < 5; i++) {
			const b = budgetFetch(f, 40);
			const r = await collectGitlab({
				token: 't',
				user,
				tz: 'UTC',
				year: 2026,
				now,
				cursor,
				fetch: b.fetch,
				remaining: b.remaining
			});
			all.push(r);
			cursor = r.next;
			if (!cursor) {
				break;
			}
		}
		expect(all[0].retryAfter).toBe(5);
		expect(all.flatMap((r) => r.days).reduce((s, d) => s + d.count, 0)).toBe(2);
	});
});
