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
const mine = (hash: string, date: string) => commit(hash, date, { uuid: '{me-uuid}', raw: 'Dev <dev@x.io>' });
const old = (hash: string) => commit(hash, '2025-06-01T00:00:00+00:00', { uuid: '{me-uuid}', raw: 'Dev <dev@x.io>' });

function bitbucketApi(commitPages: Record<string, unknown[][]>) {
	return routeFetch((u) => {
		const p = u.pathname.replace('/2.0', '');
		if (p === '/user/emails') {
			return { values: [{ email: 'dev@x.io', is_confirmed: true }, { email: 'alt@x.io', is_confirmed: true }, { email: 'nope@x.io', is_confirmed: false }] };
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
		const r = await collectBitbucket({ token: 't', user, tz: 'UTC', year: 2026, now, cursor, fetch: b.fetch, remaining: b.remaining });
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
			one: [[
				mine('a', '2026-02-01T10:00:00+00:00'),
				commit('b', '2026-02-01T11:00:00+00:00', { raw: 'Dev Laptop <alt@x.io>' }),
				commit('c', '2026-02-01T12:00:00+00:00', { raw: 'Other <nope@x.io>' }),
				commit('d', '2026-02-01T12:00:00+00:00', { uuid: '{other}', raw: 'Other <o@x.io>' })
			]],
			two: [[mine('e', '2026-04-04T09:00:00+00:00')]]
		});
		const all = await runAll(api.fetch);
		expect(all.flatMap((r) => r.days)).toEqual([
			{ date: '2026-02-01', repo: 'bitbucket:{r1}', count: 2 },
			{ date: '2026-04-04', repo: 'bitbucket:{r2}', count: 1 }
		]);
		expect(all.flatMap((r) => r.repos)).toEqual([
			{ key: 'bitbucket:{r1}', provider: 'bitbucket', name: 'ws1/one', private: true, language: 'Go' },
			{ key: 'bitbucket:{r2}', provider: 'bitbucket', name: 'ws1/two', private: false, language: null }
		]);
	});

	it('keeps paging past a mixed page and stops after two consecutive pages with nothing this year', async () => {
		const full = (n: number, f: (i: number) => unknown) => Array.from({ length: n }, (_, i) => f(i));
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
		const api = bitbucketApi({ one: [[mine('a', '2026-01-05T00:00:00+00:00')], [mine('b', '2026-01-06T00:00:00+00:00')]] });
		const all = await runAll(api.fetch, 4);
		for (const r of all) {
			if (r.next) {
				expect(atob(r.next.replace(/-/g, '+').replace(/_/g, '/'))).not.toContain('http');
			}
		}
		expect(all.flatMap((r) => r.days).reduce((s, d) => s + d.count, 0)).toBe(2);
	});
});
