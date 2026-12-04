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
	remaining: () => number;
}

/** Wraps fetch so a single Worker request never exceeds `max` subrequests. */
export function budgetFetch(f: typeof fetch, max = 40): Budget {
	let used = 0;
	return {
		fetch: (input: RequestInfo | URL, init?: RequestInit) => {
			if (used >= max) {
				return Promise.reject(new BudgetExceeded());
			}
			used++;
			return f(input, init);
		},
		remaining: () => max - used
	};
}

export async function providerJson<T>(res: Response): Promise<T> {
	if (res.ok) {
		const data: T = await res.json();
		return data;
	}
	if (res.status === 401) {
		throw new ProviderError(401);
	}
	if (res.status === 429 || (res.status === 403 && isRateLimited(res))) {
		throw new ProviderError(429, retryAfterSeconds(res));
	}
	// Any other 403 is a permission/configuration problem, not an expired session.
	throw new ProviderError(502);
}

function isRateLimited(res: Response): boolean {
	return res.headers.has('Retry-After') || res.headers.get('x-ratelimit-remaining') === '0';
}

function retryAfterSeconds(res: Response): number {
	const header = Number(res.headers.get('Retry-After'));
	if (Number.isFinite(header) && header > 0) {
		return header;
	}
	const reset = Number(res.headers.get('x-ratelimit-reset'));
	if (Number.isFinite(reset) && reset > 0) {
		return Math.max(1, Math.min(3600, Math.ceil(reset - Date.now() / 1000) + 1));
	}
	return 60;
}
