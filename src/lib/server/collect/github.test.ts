import { describe, it, expect } from 'vitest';
import fixture from './fixtures/github.json';
import { normalizeGithub, githubQuarters, collectGithub } from './github';

describe('normalizeGithub', () => {
	const r = normalizeGithub(fixture);
	it('emits one DayCount per repo per day, dates verbatim', () => {
		expect(r.days).toEqual([
			{ date: '2026-01-02', repo: 'github:11', count: 2 },
			{ date: '2026-02-10', repo: 'github:11', count: 1 },
			{ date: '2026-01-02', repo: 'github:22', count: 2 },
			{ date: '2026-05-05', repo: 'github:11', count: 4 }
		]);
	});
	it('dedupes repos across quarters', () => {
		expect(r.repos).toEqual([
			{
				key: 'github:11',
				provider: 'github',
				name: 'octo/alpha',
				private: false,
				language: 'Rust'
			},
			{ key: 'github:22', provider: 'github', name: 'octo/beta', private: false, language: null }
		]);
	});
	it('sums restricted (private) contributions across quarters', () => {
		expect(r.privateContributions).toBe(4);
	});
	it('throws a 502 ProviderError on GraphQL errors', () => {
		expect(() => normalizeGithub({ errors: [{ message: 'x' }] })).toThrow();
	});
});

describe('githubQuarters', () => {
	it('splits Jan 1..now into up to four ranges, the last ending at now', () => {
		const q = githubQuarters(2026, 'UTC', new Date('2026-08-15T12:00:00Z'));
		expect(q).toEqual([
			{ from: '2026-01-01T00:00:00.000Z', to: '2026-03-31T23:59:59.999Z' },
			{ from: '2026-04-01T00:00:00.000Z', to: '2026-06-30T23:59:59.999Z' },
			{ from: '2026-07-01T00:00:00.000Z', to: '2026-08-15T12:00:00.000Z' }
		]);
	});
});

describe('collectGithub', () => {
	it('makes a single GraphQL request and finishes', async () => {
		const calls: string[] = [];
		const f = (async (url: string, init: RequestInit) => {
			calls.push(url);
			expect(JSON.parse(String(init.body)).query).toContain('q0: contributionsCollection');
			return new Response(JSON.stringify(fixture));
		}) as unknown as typeof fetch;
		const res = await collectGithub({
			token: 't',
			user: { id: '1', login: 'o', name: 'O', avatarUrl: '' },
			tz: 'UTC',
			year: 2026,
			now: new Date('2026-08-15T12:00:00Z'),
			cursor: null,
			fetch: f,
			remaining: () => 40
		});
		expect(calls).toEqual(['https://api.github.com/graphql']);
		expect(res.next).toBeNull();
		expect(res.privateContributions).toBe(4);
		expect(res.days).toHaveLength(4);
	});
});

describe('normalizeGithub partial data (review #12)', () => {
	it('uses data alongside errors and skips null repositories', () => {
		const json = {
			errors: [{ message: 'Something went wrong while executing your query.' }],
			data: {
				viewer: {
					q0: {
						totalCommitContributions: 1,
						restrictedContributionsCount: 0,
						commitContributionsByRepository: [
							{
								repository: null,
								contributions: { nodes: [{ occurredAt: '2026-01-02T00:00:00Z', commitCount: 9 }] }
							},
							{
								repository: {
									databaseId: 5,
									nameWithOwner: 'a/b',
									isPrivate: false,
									primaryLanguage: null
								},
								contributions: { nodes: [{ occurredAt: '2026-01-03T00:00:00Z', commitCount: 1 }] }
							}
						]
					}
				}
			}
		};
		const r = normalizeGithub(json);
		expect(r.days).toEqual([{ date: '2026-01-03', repo: 'github:5', count: 1 }]);
	});
});
