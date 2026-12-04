import { describe, it, expect } from 'vitest';
import { computeStats } from './stats';
import type { DayCount, RepoRef } from './types';

const repo = (key: string, language: string | null = null, priv = false): RepoRef => ({
	key,
	provider: key.split(':')[0] as RepoRef['provider'],
	name: key,
	private: priv,
	language
});
const d = (date: string, repo: string, count = 1): DayCount => ({ date, repo, count });
const opts = { year: 2026, today: '2026-03-10', privateContributions: 0 };

describe('computeStats', () => {
	it('handles no commits at all', () => {
		const s = computeStats([], [], opts);
		expect(s.total).toBe(0);
		expect(s.activeDays).toBe(0);
		expect(s.activePct).toBe(0);
		expect(s.longestStreak).toBe(0);
		expect(s.currentStreak).toBe(0);
		expect(s.busiestDay).toBeNull();
		expect(s.busiestMonth).toBeNull();
		expect(s.busiestWeekday).toBeNull();
		expect(s.topRepos).toEqual([]);
		expect(s.languages).toEqual([]);
		expect(s.heatmap).toHaveLength(365);
		expect(s.persona.title).toBe('Fresh Start');
	});

	it('sums the same day across providers and totals per provider', () => {
		const repos = [repo('github:1', 'Rust'), repo('gitlab:2', 'Go')];
		const s = computeStats(
			[d('2026-02-03', 'github:1', 2), d('2026-02-03', 'gitlab:2', 3)],
			repos,
			opts
		);
		expect(s.total).toBe(5);
		expect(s.byProvider).toEqual({ github: 2, gitlab: 3, bitbucket: 0 });
		expect(s.busiestDay).toEqual({ date: '2026-02-03', count: 5 });
		expect(s.heatmap[33]).toBe(5);
		expect(s.activeDays).toBe(1);
		expect(s.repoCount).toBe(2);
	});

	it('counts streaks across a month boundary', () => {
		const days = ['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02', '2026-02-05'].map((x) =>
			d(x, 'github:1')
		);
		const s = computeStats(days, [repo('github:1')], opts);
		expect(s.longestStreak).toBe(4);
	});

	it('keeps the current streak alive when yesterday was active but today is not (yet)', () => {
		const days = ['2026-03-07', '2026-03-08', '2026-03-09'].map((x) => d(x, 'github:1'));
		expect(computeStats(days, [repo('github:1')], opts).currentStreak).toBe(3);
		expect(
			computeStats(days, [repo('github:1')], { ...opts, today: '2026-03-11' }).currentStreak
		).toBe(0);
	});

	it('computes active percentage over elapsed days', () => {
		const s = computeStats([d('2026-01-01', 'github:1')], [repo('github:1')], {
			...opts,
			today: '2026-01-04'
		});
		expect(s.elapsedDays).toBe(4);
		expect(s.activePct).toBe(25);
	});

	it('ranks top repos (max 5) and buckets languages into top 5 + Other', () => {
		const langs = ['A', 'B', 'C', 'D', 'E', 'F', null];
		const repos = langs.map((l, i) => repo(`github:${i}`, l));
		const days = repos.map((r, i) => d('2026-01-02', r.key, 10 - i));
		const s = computeStats(days, repos, opts);
		expect(s.topRepos.map((r) => r.repo.key)).toEqual([
			'github:0',
			'github:1',
			'github:2',
			'github:3',
			'github:4'
		]);
		expect(s.languages.map((l) => l.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'Other']);
		expect(s.languages.at(-1)!.count).toBe(5 + 4);
		expect(s.languages.reduce((t, l) => t + l.pct, 0)).toBeCloseTo(100);
	});

	it('finds busiest month and weekday', () => {
		// 2026-03-02 is a Monday
		const s = computeStats(
			[
				d('2026-03-02', 'github:1', 4),
				d('2026-03-09', 'github:1', 1),
				d('2026-01-06', 'github:1', 2)
			],
			[repo('github:1')],
			opts
		);
		expect(s.busiestMonth).toEqual({ month: 3, count: 5 });
		expect(s.busiestWeekday).toEqual({ weekday: 1, count: 5 });
	});

	it('picks personas deterministically', () => {
		// 2026-01-03/04 are Sat/Sun
		const weekend = computeStats(
			[d('2026-01-03', 'github:1', 3), d('2026-01-05', 'github:1', 1)],
			[repo('github:1')],
			opts
		);
		expect(weekend.persona.title).toBe('Weekend Warrior');
		const streak = Array.from({ length: 30 }, (_, i) =>
			d(`2026-02-${String((i % 28) + 1).padStart(2, '0')}`, 'github:1')
		);
		const weekdaysOnly = computeStats(
			Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 0, 5 + i)))
				.filter((x) => x.getUTCDay() % 6 !== 0)
				.map((x) => d(x.toISOString().slice(0, 10), 'github:1')),
			[repo('github:1')],
			opts
		);
		expect(weekdaysOnly.persona.title).not.toBe('Weekend Warrior');
		expect(computeStats(streak, [repo('github:1')], opts).persona).toEqual(
			computeStats(streak, [repo('github:1')], opts).persona
		);
	});

	it('passes through private contributions', () => {
		expect(computeStats([], [], { ...opts, privateContributions: 12 }).privateContributions).toBe(
			12
		);
	});
});
