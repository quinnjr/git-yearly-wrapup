import { describe, it, expect } from 'vitest';
import { collectAll, loadCache, saveCache } from './collector';
import type { CollectResponse } from './types';

const resp = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const page = (n: number, next: string | null): CollectResponse => ({
	days: [{ date: '2026-01-0' + n, repo: 'x:' + n, count: n }],
	repos: [{ key: 'x:' + n, provider: 'github', name: 'r' + n, private: false, language: null }],
	next,
	progress: { done: n, total: 2, label: '' }
});

describe('collectAll', () => {
	it('marks a revoked provider as reconnect while others finish', async () => {
		const f = (async (url: string) => {
			if (url.includes('/gitlab/')) {
				return resp({ error: 'reconnect' }, 401);
			}
			return resp(page(1, null));
		}) as unknown as typeof fetch;
		const state = await collectAll(['github', 'gitlab'], { tz: 'UTC', fetch: f, onUpdate: () => {}, sleep: async () => {} });
		expect(state.github!.status).toBe('done');
		expect(state.github!.days).toHaveLength(1);
		expect(state.gitlab!.status).toBe('reconnect');
	});

	it('waits for retryAfter on 429 and resumes from the same cursor without double counting', async () => {
		const bodies: unknown[] = [];
		let calls = 0;
		const f = (async (_url: string, init: RequestInit) => {
			bodies.push(JSON.parse(String(init.body)));
			calls++;
			if (calls === 1) {
				return resp(page(1, 'c1'));
			}
			if (calls === 2) {
				return resp({ error: 'rate_limited', retryAfter: 7 }, 429);
			}
			return resp(page(2, null));
		}) as unknown as typeof fetch;
		const slept: number[] = [];
		const seen: string[] = [];
		const state = await collectAll(['bitbucket'], {
			tz: 'UTC',
			fetch: f,
			onUpdate: (s) => seen.push(s.bitbucket!.status),
			sleep: async (ms) => {
				slept.push(ms);
			}
		});
		expect(slept).toEqual([7000]);
		expect(seen).toContain('waiting');
		expect(bodies.map((b) => (b as { cursor: string | null }).cursor)).toEqual([null, 'c1', 'c1']);
		expect(state.bitbucket!.status).toBe('done');
		expect(state.bitbucket!.days.reduce((t, d) => t + d.count, 0)).toBe(3);
	});

	it('retries transient upstream errors twice, then gives up with error', async () => {
		let calls = 0;
		const f = (async () => {
			calls++;
			return resp({ error: 'upstream' }, 502);
		}) as unknown as typeof fetch;
		const state = await collectAll(['github'], { tz: 'UTC', fetch: f, onUpdate: () => {}, sleep: async () => {} });
		expect(calls).toBe(3);
		expect(state.github!.status).toBe('error');
	});

	it('serializes requests within a provider', async () => {
		let inFlight = 0;
		let maxInFlight = 0;
		let n = 0;
		const f = (async () => {
			inFlight++;
			maxInFlight = Math.max(maxInFlight, inFlight);
			await new Promise((r) => setTimeout(r, 1));
			inFlight--;
			n++;
			return resp(page(1, n < 3 ? 'c' + n : null));
		}) as unknown as typeof fetch;
		await collectAll(['github'], { tz: 'UTC', fetch: f, onUpdate: () => {}, sleep: async () => {} });
		expect(maxInFlight).toBe(1);
	});
});

describe('cache', () => {
	it('round-trips via a Storage-like object keyed by year', () => {
		const m = new Map<string, string>();
		const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
		saveCache(storage, 2026, { github: { status: 'done', progress: { done: 1, total: 1, label: '' }, days: [], repos: [], privateContributions: 2 } });
		expect(loadCache(storage, 2026)?.github?.privateContributions).toBe(2);
		expect(loadCache(storage, 2025)).toBeNull();
		expect([...m.keys()]).toEqual(['wr_cache_2026']);
	});
});
