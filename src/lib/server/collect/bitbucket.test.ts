import { describe, it, expect } from 'vitest';
import { collectBitbucket } from './bitbucket';
import { budgetFetch } from '../budget';
import { routeFetch } from './testing';
import type { CollectResponse } from '../../types';

const user = { id: '{me-uuid}', login: 'dev', name: 'Dev', avatarUrl: '' };
const now = new Date('2026-06-01T00:00:00Z');

const commit = (hash: string, date: string, author: { uuid?: string; raw: string }) => ({
	hash,
	date,
	author: { raw: author.raw, ...(author.uuid ? { user: { uuid: author.uuid } } : {}) }
});
const mine = (hash: string, date: string) =>
	commit(hash, date, { uuid: '{me-uuid}', raw: 'Dev <dev@x.io>' });
const old = (hash: string) =>
	commit(hash, '2025-06-01T00:00:00+00:00', { uuid: '{me-uuid}', raw: 'Dev <dev@x.io>' });

function bitbucketApi(commitPages: Record<string, unknown[][]>) {
	return routeFetch((u) => {
		const p = u.pathname.replace('/2.0', '');
		if (p === '/user/emails') {
			return {
				values: [
					{ email: 'dev@x.io', is_confirmed: true },
					{ email: 'alt@x.io', is_confirmed: true },
					{ email: 'nope@x.io', is_confirmed: false }
				]
			};
		}
		if (p === '/user/workspaces') {
			return { values: [{ workspace: { slug: 'ws1' } }] };
		}
		if (p === '/repositories/ws1') {
			return {
				values: [
					{ uuid: '{r1}', full_name: 'ws1/one', is_private: true, language: 'go' },
					{ uuid: '{r2}', full_name: 'ws1/two', is_private: false, language: '' }
				]
			};
		}
		const m = p.match(/^\/repositories\/ws1\/(one|two)\/commits$/);
		if (m) {
			const pages = commitPages[m[1]] ?? [[]];
			const page = Number(u.searchParams.get('page') ?? '1');
			const body: Record<string, unknown> = { values: pages[page - 1] ?? [] };
			if (page < pages.length) {
				body.next = `https://api.bitbucket.org/2.0/repositories/ws1/${m[1]}/commits?pagelen=100&page=${page + 1}`;
			}
			return body;
		}
		return undefined;
	});
}

async function runAll(f: typeof fetch, max = 40): Promise<CollectResponse[]> {
	const out: CollectResponse[] = [];
	let cursor: string | null = null;
	for (let i = 0; i < 50; i++) {
		const b = budgetFetch(f, max);
		const r = await collectBitbucket({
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

describe('collectBitbucket', () => {
	it('walks workspaces → repos and matches author by uuid or confirmed email', async () => {
		const api = bitbucketApi({
			one: [
				[
					mine('a', '2026-02-01T10:00:00+00:00'),
					commit('b', '2026-02-01T11:00:00+00:00', { raw: 'Dev Laptop <alt@x.io>' }),
					commit('c', '2026-02-01T12:00:00+00:00', { raw: 'Other <nope@x.io>' }),
					commit('d', '2026-02-01T12:00:00+00:00', { uuid: '{other}', raw: 'Other <o@x.io>' })
				]
			],
			two: [[mine('e', '2026-04-04T09:00:00+00:00')]]
		});
		const all = await runAll(api.fetch);
		expect(all.flatMap((r) => r.days)).toEqual([
			{ date: '2026-02-01', repo: 'bitbucket:{r1}', count: 2 },
			{ date: '2026-04-04', repo: 'bitbucket:{r2}', count: 1 }
		]);
		expect(all.flatMap((r) => r.repos)).toEqual([
			{
				key: 'bitbucket:{r1}',
				provider: 'bitbucket',
				name: 'ws1/one',
				private: true,
				language: 'Go'
			},
			{
				key: 'bitbucket:{r2}',
				provider: 'bitbucket',
				name: 'ws1/two',
				private: false,
				language: null
			}
		]);
	});

	it('keeps paging past a mixed page and stops after two consecutive pages with nothing this year', async () => {
		const full = (n: number, f: (i: number) => unknown) =>
			Array.from({ length: n }, (_, i) => f(i));
		const api = bitbucketApi({
			one: [
				[mine('a', '2026-01-05T00:00:00+00:00'), old('o1')],
				full(100, (i) => old(`p2-${i}`)),
				[mine('late', '2026-03-01T00:00:00+00:00')],
				full(100, (i) => old(`p4-${i}`)),
				full(100, (i) => old(`p5-${i}`)),
				[mine('never', '2026-03-02T00:00:00+00:00')]
			]
		});
		const all = await runAll(api.fetch);
		const commitCalls = api.calls.filter((c) => c.includes('/one/commits'));
		expect(commitCalls).toHaveLength(5);
		expect(all.flatMap((r) => r.days).reduce((s, d) => s + d.count, 0)).toBe(2);
	});

	it('never puts a URL in the cursor', async () => {
		const api = bitbucketApi({
			one: [[mine('a', '2026-01-05T00:00:00+00:00')], [mine('b', '2026-01-06T00:00:00+00:00')]]
		});
		const all = await runAll(api.fetch, 4);
		for (const r of all) {
			if (r.next) {
				expect(atob(r.next.replace(/-/g, '+').replace(/_/g, '/'))).not.toContain('http');
			}
		}
		expect(all.flatMap((r) => r.days).reduce((s, d) => s + d.count, 0)).toBe(2);
	});
});

describe('collectBitbucket review fixes', () => {
	it('asks only for the fields it needs and only repos updated this year (#1, #4)', async () => {
		const api = bitbucketApi({ one: [[mine('a', '2026-02-01T10:00:00+00:00')]] });
		await runAll(api.fetch);
		const repoList = api.calls.find((c) => c.startsWith('/2.0/repositories/ws1?'))!;
		const commits = api.calls.find((c) => c.includes('/one/commits'))!;
		const q = new URL('https://x' + repoList).searchParams;
		expect(q.get('q')).toBe('updated_on>=2026-01-01T00:00:00.000Z');
		expect(q.get('fields')).toContain('values.full_name');
		expect(new URL('https://x' + commits).searchParams.get('fields')).toBe(
			'next,values.hash,values.date,values.author.raw,values.author.user.uuid'
		);
	});

	it('returns finished work with retryAfter when rate limited mid-request, then resumes (#10)', async () => {
		const pages = [
			[mine('a', '2026-01-05T00:00:00+00:00')],
			[mine('b', '2026-01-06T00:00:00+00:00')],
			[mine('c', '2026-01-07T00:00:00+00:00')]
		];
		const api = bitbucketApi({ one: pages });
		let limited = false;
		const f = (async (input: string) => {
			if (String(input).includes('/one/commits') && String(input).includes('page=3') && !limited) {
				limited = true;
				return new Response('', { status: 429, headers: { 'Retry-After': '12' } });
			}
			return api.fetch(input);
		}) as unknown as typeof fetch;
		const b = budgetFetch(f, 40);
		const first = await collectBitbucket({
			token: 't',
			user,
			tz: 'UTC',
			year: 2026,
			now,
			cursor: null,
			fetch: b.fetch,
			remaining: b.remaining
		});
		expect(first.retryAfter).toBe(12);
		expect(first.next).not.toBeNull();
		expect(first.days.reduce((s, d) => s + d.count, 0)).toBe(2);
		const b2 = budgetFetch(f, 40);
		const second = await collectBitbucket({
			token: 't',
			user,
			tz: 'UTC',
			year: 2026,
			now,
			cursor: first.next,
			fetch: b2.fetch,
			remaining: b2.remaining
		});
		expect(second.days.reduce((s, d) => s + d.count, 0)).toBe(1);
	});

	it('rejects a tampered cursor with dot-only path segments (#11)', async () => {
		const evil = btoa(
			JSON.stringify({
				phase: 'commits',
				page: 1,
				workspaces: [],
				wi: 0,
				repos: [{ n: '../..', u: 'x' }],
				ri: 0,
				commitsPage: null,
				oldPages: 0
			})
		);
		const api = bitbucketApi({});
		const b = budgetFetch(api.fetch, 40);
		await collectBitbucket({
			token: 't',
			user,
			tz: 'UTC',
			year: 2026,
			now,
			cursor: evil,
			fetch: b.fetch,
			remaining: b.remaining
		});
		expect(api.calls.some((c) => c.includes('..'))).toBe(false);
		expect(api.calls.some((c) => c.startsWith('/2.0/user/workspaces'))).toBe(true);
	});
});

describe('collectBitbucket CPU cap (review #1)', () => {
	it('parses at most 12 commit pages per request', async () => {
		const pages = Array.from({ length: 30 }, (_, i) => [
			mine(`c${i}`, '2026-02-01T10:00:00+00:00')
		]);
		const api = bitbucketApi({ one: pages });
		const b = budgetFetch(api.fetch, 40);
		const r = await collectBitbucket({
			token: 't',
			user,
			tz: 'UTC',
			year: 2026,
			now,
			cursor: null,
			fetch: b.fetch,
			remaining: b.remaining
		});
		expect(api.calls.filter((x) => x.includes('/commits')).length).toBeLessThanOrEqual(12);
		expect(r.next).not.toBeNull();
	});
});
