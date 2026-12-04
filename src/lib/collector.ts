import type { CollectProgress, CollectResponse, DayCount, Provider, RepoRef } from './types';

export type ProviderStatus = 'idle' | 'loading' | 'waiting' | 'done' | 'reconnect' | 'error';

export interface ProviderState {
	status: ProviderStatus;
	progress: CollectProgress;
	/** epoch ms, set while waiting out a rate limit */
	waitUntil?: number;
	days: DayCount[];
	repos: RepoRef[];
	privateContributions: number;
}

export type CollectState = Partial<Record<Provider, ProviderState>>;

export interface CollectOptions {
	tz: string;
	fetch?: typeof fetch;
	onUpdate: (state: CollectState) => void;
	sleep?: (ms: number) => Promise<void>;
	/** Already-finished provider states to carry into the result (not re-collected). */
	initial?: CollectState;
}

/** Providers that still need collecting: connected ones without a cached `done` state. */
export function providersToCollect(connected: Provider[], cached: CollectState | null): Provider[] {
	return connected.filter((p) => cached?.[p]?.status !== 'done');
}

const MAX_TRANSIENT_RETRIES = 2;
const MAX_CALLS = 2000;

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Drives each provider's collect cursor to completion. Providers run in parallel;
 * requests within one provider are strictly sequential (GitLab refresh tokens rotate).
 */
export async function collectAll(
	providers: Provider[],
	opts: CollectOptions
): Promise<CollectState> {
	const f = opts.fetch ?? fetch;
	const sleep = opts.sleep ?? defaultSleep;
	const state: CollectState = { ...structuredClone(opts.initial ?? {}) };
	const emit = () => opts.onUpdate(structuredClone(state));

	for (const p of providers) {
		state[p] = {
			status: 'loading',
			progress: { done: 0, total: null, label: 'Starting…' },
			days: [],
			repos: [],
			privateContributions: 0
		};
	}
	emit();

	await Promise.all(
		providers.map(async (p) => {
			const s = state[p]!;
			let cursor: string | null = null;
			let transient = 0;
			for (let calls = 0; calls < MAX_CALLS; calls++) {
				let res: Response;
				try {
					res = await f(`/api/${p}/collect`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ cursor, tz: opts.tz })
					});
				} catch {
					res = new Response(null, { status: 599 });
				}
				if (res.status === 401) {
					s.status = 'reconnect';
					emit();
					return;
				}
				if (res.status === 429) {
					const body = (await res.json().catch(() => ({}))) as { retryAfter?: number };
					const ms = Math.max(1, body.retryAfter ?? 60) * 1000;
					s.status = 'waiting';
					s.waitUntil = Date.now() + ms;
					emit();
					await sleep(ms);
					s.status = 'loading';
					s.waitUntil = undefined;
					emit();
					continue;
				}
				if (!res.ok) {
					if (transient++ < MAX_TRANSIENT_RETRIES) {
						await sleep(2000 * transient);
						continue;
					}
					s.status = 'error';
					emit();
					return;
				}
				transient = 0;
				const body: CollectResponse = await res.json();
				s.days.push(...body.days);
				s.repos.push(...body.repos);
				s.privateContributions += body.privateContributions ?? 0;
				s.progress = body.progress;
				cursor = body.next;
				if (cursor && body.retryAfter) {
					const ms = Math.max(1, body.retryAfter) * 1000;
					s.status = 'waiting';
					s.waitUntil = Date.now() + ms;
					emit();
					await sleep(ms);
					s.status = 'loading';
					s.waitUntil = undefined;
				}
				if (!cursor) {
					s.status = 'done';
					emit();
					return;
				}
				emit();
			}
			s.status = 'error';
			emit();
		})
	);
	return state;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const cacheKey = (year: number) => `wr_cache_${year}`;

export function saveCache(storage: StorageLike, year: number, state: CollectState): void {
	try {
		storage.setItem(cacheKey(year), JSON.stringify(state));
	} catch {
		// quota exceeded or storage disabled: caching is best-effort
	}
}

export function loadCache(storage: StorageLike, year: number): CollectState | null {
	try {
		const raw = storage.getItem(cacheKey(year));
		return raw ? (JSON.parse(raw) as CollectState) : null;
	} catch {
		return null;
	}
}

export function clearCache(storage: StorageLike, year: number): void {
	storage.removeItem(cacheKey(year));
}
