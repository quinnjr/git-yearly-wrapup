export class BudgetExceeded extends Error {
	constructor() {
		super('Subrequest budget exceeded');
	}
}

export class ProviderError extends Error {
	constructor(
		public status: 401 | 429 | 502,
		public retryAfter?: number
	) {
		super(`Provider error ${status}`);
	}
}

export interface Budget {
	fetch: typeof fetch;
	remaining(): number;
}

/** Wraps fetch so a single Worker request never exceeds `max` subrequests. */
export function budgetFetch(f: typeof fetch, max = 40): Budget {
	let used = 0;
	return {
		fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
			if (used >= max) {
				return Promise.reject(new BudgetExceeded());
			}
			used++;
			return f(input, init);
		}) as typeof fetch,
		remaining: () => max - used
	};
}

export async function providerJson<T>(res: Response): Promise<T> {
	if (res.ok) {
		return (await res.json()) as T;
	}
	if (res.status === 401 || res.status === 403) {
		throw new ProviderError(401);
	}
	if (res.status === 429) {
		const header = Number(res.headers.get('Retry-After'));
		throw new ProviderError(429, Number.isFinite(header) && header > 0 ? header : 60);
	}
	throw new ProviderError(502);
}
