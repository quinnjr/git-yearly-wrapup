import type { DayCount, RepoRef } from './types';
import { dateFromDayOfYear, daysInYear } from './time';
import type { CardUser } from './card';

/** Deterministic sample data for the landing page preview. */
export function demoData(
	year: number,
	todayIndex: number
): { days: DayCount[]; repos: RepoRef[]; user: CardUser } {
	const repos: RepoRef[] = [
		{
			key: 'github:1',
			provider: 'github',
			name: 'tidewater/sonar-sim',
			private: false,
			language: 'Rust'
		},
		{
			key: 'gitlab:2',
			provider: 'gitlab',
			name: 'harbor-ops/ferry-schedules',
			private: true,
			language: 'TypeScript'
		},
		{
			key: 'github:3',
			provider: 'github',
			name: 'okonkwo-a/dotfiles',
			private: false,
			language: 'Shell'
		},
		{
			key: 'bitbucket:4',
			provider: 'bitbucket',
			name: 'lumen-labs/tilemap-editor',
			private: false,
			language: 'Go'
		},
		{
			key: 'github:5',
			provider: 'github',
			name: 'tidewater/buoy-firmware',
			private: false,
			language: 'C'
		},
		{
			key: 'gitlab:6',
			provider: 'gitlab',
			name: 'harbor-ops/manifest-api',
			private: true,
			language: 'Python'
		}
	];
	let seed = 20_261_203;
	const rand = () => {
		seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
		return seed / 2_147_483_648;
	};
	const days: DayCount[] = [];
	const last = Math.min(todayIndex, daysInYear(year) - 1);
	for (let i = 0; i <= last; i++) {
		const weekday = new Date(Date.UTC(year, 0, 1 + i)).getUTCDay();
		const busy = weekday === 0 || weekday === 6 ? 0.35 : 0.78;
		if (rand() > busy) {
			continue;
		}
		const burst = i > 250 && i < 285 ? 3 : 1;
		const repo = repos[Math.floor(Math.pow(rand(), 1.6) * repos.length)];
		days.push({
			date: dateFromDayOfYear(year, i),
			repo: repo.key,
			count: Math.ceil(rand() * 7 * burst)
		});
	}
	return {
		days,
		repos,
		user: {
			name: 'Adaeze Okonkwo',
			avatarSrc: null,
			handles: [
				{ provider: 'github', login: 'okonkwo-a' },
				{ provider: 'gitlab', login: 'adaeze.ok' }
			]
		}
	};
}
