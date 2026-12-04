import { PROVIDERS, type DayCount, type Provider, type RepoRef } from './types';
import { dateFromDayOfYear, dayOfYear, daysInYear } from './time';

export interface Persona {
	title: string;
	blurb: string;
}

export interface Stats {
	year: number;
	total: number;
	byProvider: Record<Provider, number>;
	repoCount: number;
	activeDays: number;
	elapsedDays: number;
	activePct: number;
	longestStreak: number;
	currentStreak: number;
	busiestDay: { date: string; count: number } | null;
	/** month is 1-based */
	busiestMonth: { month: number; count: number } | null;
	/** weekday 0 = Sunday */
	busiestWeekday: { weekday: number; count: number } | null;
	weekdayTotals: number[];
	monthTotals: number[];
	topRepos: { repo: RepoRef; count: number }[];
	languages: { name: string; count: number; pct: number }[];
	heatmap: number[];
	persona: Persona;
	privateContributions: number;
}

export interface StatsOptions {
	year: number;
	/** YYYY-MM-DD in the user's timezone */
	today: string;
	privateContributions: number;
}

function argmax(values: number[]): number {
	let best = -1;
	for (let i = 0; i < values.length; i++) {
		if (values[i] > 0 && (best === -1 || values[i] > values[best])) {
			best = i;
		}
	}
	return best;
}

function pickPersona(s: Omit<Stats, 'persona'>): Persona {
	if (s.total === 0) {
		return { title: 'Fresh Start', blurb: 'A clean slate. Next year’s card writes itself.' };
	}
	const weekend = s.weekdayTotals[0] + s.weekdayTotals[6];
	const named = s.languages.filter((l) => l.name !== 'Other').length;
	if (weekend / s.total >= 0.35) {
		return { title: 'Weekend Warrior', blurb: 'Saturdays are for shipping.' };
	}
	if (s.longestStreak >= 30) {
		return {
			title: 'Streak Machine',
			blurb: `${s.longestStreak} days without breaking the chain.`
		};
	}
	if (s.busiestDay && s.busiestDay.count >= 50) {
		return {
			title: 'Big Bang Committer',
			blurb: `${s.busiestDay.count} commits in a single day. Wow.`
		};
	}
	if (named >= 5) {
		return { title: 'Polyglot', blurb: `Fluent in ${named}+ languages.` };
	}
	if (s.repoCount >= 20) {
		return { title: 'Repo Hopper', blurb: `Spread across ${s.repoCount} repositories.` };
	}
	if (s.activePct >= 60) {
		return { title: 'Daily Driver', blurb: 'Showing up, most days, all year.' };
	}
	return { title: 'Steady Shipper', blurb: 'Commit by commit, it all adds up.' };
}

export function computeStats(days: DayCount[], repos: RepoRef[], opts: StatsOptions): Stats {
	const { year, today, privateContributions } = opts;
	const repoByKey = new Map(repos.map((r) => [r.key, r]));
	const heatmap = new Array<number>(daysInYear(year)).fill(0);
	const byProvider = Object.fromEntries(PROVIDERS.map((p) => [p, 0])) as Record<Provider, number>;
	const perRepo = new Map<string, number>();
	const perLanguage = new Map<string, number>();
	let total = 0;

	for (const d of days) {
		if (!d.date.startsWith(`${year}-`) || d.count <= 0) {
			continue;
		}
		total += d.count;
		heatmap[dayOfYear(d.date)] += d.count;
		const provider = d.repo.split(':')[0] as Provider;
		if (provider in byProvider) {
			byProvider[provider] += d.count;
		}
		perRepo.set(d.repo, (perRepo.get(d.repo) ?? 0) + d.count);
		const lang = repoByKey.get(d.repo)?.language ?? 'Other';
		perLanguage.set(lang, (perLanguage.get(lang) ?? 0) + d.count);
	}

	const todayIdx = Math.min(dayOfYear(today), heatmap.length - 1);
	const elapsedDays = todayIdx + 1;
	let activeDays = 0;
	let longestStreak = 0;
	let run = 0;
	const weekdayTotals = new Array<number>(7).fill(0);
	const monthTotals = new Array<number>(12).fill(0);
	let busiestIdx = -1;
	for (let i = 0; i < heatmap.length; i++) {
		const n = heatmap[i];
		if (n > 0) {
			activeDays++;
			run++;
			longestStreak = Math.max(longestStreak, run);
			const date = new Date(Date.UTC(year, 0, 1 + i));
			weekdayTotals[date.getUTCDay()] += n;
			monthTotals[date.getUTCMonth()] += n;
			if (busiestIdx === -1 || n > heatmap[busiestIdx]) {
				busiestIdx = i;
			}
		} else {
			run = 0;
		}
	}

	let currentStreak = 0;
	let i = heatmap[todayIdx] > 0 ? todayIdx : todayIdx - 1;
	while (i >= 0 && heatmap[i] > 0) {
		currentStreak++;
		i--;
	}

	const topRepos = [...perRepo]
		.map(([key, count]) => ({ repo: repoByKey.get(key) ?? unknownRepo(key), count }))
		.sort((a, b) => b.count - a.count || a.repo.name.localeCompare(b.repo.name))
		.slice(0, 5);

	const named = [...perLanguage]
		.filter(([n]) => n !== 'Other')
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	const other = (perLanguage.get('Other') ?? 0) + named.slice(5).reduce((t, [, c]) => t + c, 0);
	const langRows = named.slice(0, 5).map(([name, count]) => ({ name, count }));
	if (other > 0) {
		langRows.push({ name: 'Other', count: other });
	}
	const languages = langRows.map((l) => ({ ...l, pct: total ? (l.count / total) * 100 : 0 }));

	const month = argmax(monthTotals);
	const weekday = argmax(weekdayTotals);
	const base: Omit<Stats, 'persona'> = {
		year,
		total,
		byProvider,
		repoCount: perRepo.size,
		activeDays,
		elapsedDays,
		activePct: elapsedDays ? Math.round((activeDays / elapsedDays) * 1000) / 10 : 0,
		longestStreak,
		currentStreak,
		busiestDay:
			busiestIdx >= 0
				? { date: dateFromDayOfYear(year, busiestIdx), count: heatmap[busiestIdx] }
				: null,
		busiestMonth: month >= 0 ? { month: month + 1, count: monthTotals[month] } : null,
		busiestWeekday: weekday >= 0 ? { weekday, count: weekdayTotals[weekday] } : null,
		weekdayTotals,
		monthTotals,
		topRepos,
		languages,
		heatmap,
		privateContributions
	};
	return { ...base, persona: pickPersona(base) };
}

function unknownRepo(key: string): RepoRef {
	return {
		key,
		provider: key.split(':')[0] as Provider,
		name: key,
		private: false,
		language: null
	};
}
