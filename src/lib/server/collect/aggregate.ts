import type { DayCount } from '../../types';
import { providerJson } from '../budget';

/** Accumulates per-(date, repo) commit counts. */
export class DayAccumulator {
	private counts = new Map<string, number>();

	add(date: string, repo: string, n = 1): void {
		const k = `${date}|${repo}`;
		this.counts.set(k, (this.counts.get(k) ?? 0) + n);
	}

	toDays(): DayCount[] {
		return [...this.counts].map(([k, count]) => {
			const i = k.indexOf('|');
			return { date: k.slice(0, i), repo: k.slice(i + 1), count };
		});
	}
}

/** Pulls the email out of a git author string like `Name <email>`. */
export function emailFromRaw(raw: string): string | null {
	const m = raw.match(/<([^>]+)>/);
	return m ? m[1].trim().toLowerCase() : null;
}

/** Fetch JSON, returning null for statuses that mean "skip this resource" (not a session problem). */
export async function fetchOptional<T>(
	f: typeof fetch,
	url: string,
	headers: Record<string, string>
): Promise<{ data: T; res: Response } | null> {
	const res = await f(url, { headers });
	if (res.status === 403 || res.status === 404 || res.status === 409) {
		return null;
	}
	return { data: await providerJson<T>(res), res };
}
