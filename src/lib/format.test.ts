import { describe, it, expect } from 'vitest';
import { heatmapWeeks, repoLabel, shortDate, compact, heatLevel } from './format';

describe('heatmapWeeks', () => {
	it('lays the year out in Sunday-first week columns with leading padding', () => {
		// 2026-01-01 is a Thursday (weekday 4)
		const weeks = heatmapWeeks(
			2026,
			new Array(365).fill(0).map((_, i) => i)
		);
		expect(weeks[0].slice(0, 4)).toEqual([null, null, null, null]);
		expect(weeks[0][4]).toEqual({ index: 0, count: 0 });
		expect(weeks).toHaveLength(53);
		expect(weeks.flat().filter(Boolean)).toHaveLength(365);
	});
});

describe('repoLabel', () => {
	const r = {
		key: 'gitlab:1',
		provider: 'gitlab' as const,
		name: 'grp/secret',
		private: true,
		language: null
	};
	it('hides private repo names unless allowed', () => {
		expect(repoLabel(r, false)).toBe('Private repo');
		expect(repoLabel(r, true)).toBe('grp/secret');
		expect(repoLabel({ ...r, private: false }, false)).toBe('grp/secret');
	});
});

describe('shortDate / compact / heatLevel', () => {
	it('formats dates without timezone drift', () => {
		expect(shortDate('2026-03-02')).toBe('Mar 2');
	});
	it('compacts big numbers', () => {
		expect(compact(987)).toBe('987');
		expect(compact(12345)).toBe('12.3k');
	});
	it('buckets counts into 5 levels relative to the max', () => {
		expect(heatLevel(0, 20)).toBe(0);
		expect(heatLevel(1, 20)).toBe(1);
		expect(heatLevel(20, 20)).toBe(4);
		expect(heatLevel(3, 0)).toBe(0);
	});
});
