export const PROVIDERS = ['github', 'gitlab', 'bitbucket'] as const;
export type Provider = (typeof PROVIDERS)[number];

export function isProvider(value: string): value is Provider {
	return (PROVIDERS as readonly string[]).includes(value);
}

export interface RepoRef {
	/** `<provider>:<id>` */
	key: string;
	provider: Provider;
	name: string;
	private: boolean;
	language: string | null;
}

export interface DayCount {
	/** YYYY-MM-DD in the user's timezone (GitHub: as GitHub reports it) */
	date: string;
	/** RepoRef.key */
	repo: string;
	count: number;
}

export interface CollectProgress {
	done: number;
	total: number | null;
	label: string;
}

export interface CollectResponse {
	days: DayCount[];
	repos: RepoRef[];
	privateContributions?: number;
	next: string | null;
	progress: CollectProgress;
	/** Set when the provider rate-limited mid-request: the work so far is returned, wait this many seconds before `next`. */
	retryAfter?: number;
}

export interface PublicUser {
	login: string;
	name: string;
	avatarUrl: string;
}
