import type { RepoRef } from './types';

export const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];
export const WEEKDAYS = [
	'Sunday',
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday'
];

export interface HeatCell {
	index: number;
	count: number;
}

/** Sunday-first week columns; cells before Jan 1 / after Dec 31 are null. */
export function heatmapWeeks(year: number, heatmap: number[]): (HeatCell | null)[][] {
	const lead = new Date(Date.UTC(year, 0, 1)).getUTCDay();
	const cells: (HeatCell | null)[] = [
		...new Array<null>(lead).fill(null),
		...heatmap.map((count, index) => ({ index, count }))
	];
	while (cells.length % 7 !== 0) {
		cells.push(null);
	}
	const weeks: (HeatCell | null)[][] = [];
	for (let i = 0; i < cells.length; i += 7) {
		weeks.push(cells.slice(i, i + 7));
	}
	return weeks;
}

export function repoLabel(repo: RepoRef, showPrivate: boolean): string {
	return repo.private && !showPrivate ? 'Private repo' : repo.name;
}

export function shortDate(date: string): string {
	const [, m, d] = date.split('-').map(Number);
	return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
}

export function compact(n: number): string {
	if (n < 10_000) {
		return n.toLocaleString('en-US');
	}
	return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
}

/** 0 = empty, 1..4 = quartiles of the max. */
export function heatLevel(count: number, max: number): number {
	if (count <= 0 || max <= 0) {
		return 0;
	}
	return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}
