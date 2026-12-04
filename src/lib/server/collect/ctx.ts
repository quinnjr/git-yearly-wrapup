import type { TokenUser } from '../oauth';

export interface CollectCtx {
	token: string;
	user: TokenUser;
	tz: string;
	year: number;
	now: Date;
	cursor: string | null;
	fetch: typeof fetch;
	/** Subrequests still allowed in this Worker request. */
	remaining: () => number;
}

export function encodeCursor(value: unknown): string {
	return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeCursor<T>(cursor: string | null): T | null {
	if (!cursor) {
		return null;
	}
	try {
		return JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/'))) as T;
	} catch {
		return null;
	}
}
