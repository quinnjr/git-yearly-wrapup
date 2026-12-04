const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
	let f = formatters.get(tz);
	if (!f) {
		try {
			f = new Intl.DateTimeFormat('en-CA', {
				timeZone: tz,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit',
				hourCycle: 'h23'
			});
		} catch {
			return formatter('UTC');
		}
		formatters.set(tz, f);
	}
	return f;
}

function parts(ms: number, tz: string): Record<string, number> {
	const out: Record<string, number> = {};
	for (const p of formatter(tz).formatToParts(new Date(ms))) {
		if (p.type !== 'literal') {
			out[p.type] = Number(p.value);
		}
	}
	return out;
}

/** Offset of `tz` from UTC at instant `ms`, in milliseconds (local - UTC). */
function tzOffset(ms: number, tz: string): number {
	const p = parts(ms, tz);
	const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return asUtc - Math.floor(ms / 1000) * 1000;
}

export function isValidTimeZone(tz: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

const BUCKET = 15 * 60_000;
const offsetCache = new Map<string, number>();

/**
 * UTC offset of `tz` at `ms`, cached per 15-minute UTC bucket. All current offsets are whole
 * multiples of 15 minutes, so every offset transition lands on a bucket boundary and the cached
 * value is exact for the whole bucket.
 */
function cachedOffset(ms: number, tz: string): number {
	const bucket = Math.floor(ms / BUCKET);
	const key = `${tz}|${bucket}`;
	let off = offsetCache.get(key);
	if (off === undefined) {
		off = tzOffset(bucket * BUCKET, tz);
		if (offsetCache.size > 50_000) {
			offsetCache.clear();
		}
		offsetCache.set(key, off);
	}
	return off;
}

/** YYYY-MM-DD of an ISO instant in timezone `tz` (UTC if `tz` is invalid). */
export function localDate(iso: string, tz: string): string {
	const ms = Date.parse(iso);
	return new Date(ms + cachedOffset(ms, tz)).toISOString().slice(0, 10);
}

/** UTC ISO instant of local midnight starting `year-month-day` in timezone `tz` (month is 1-based). */
export function localMidnightIso(year: number, month: number, day: number, tz: string): string {
	const guess = Date.UTC(year, month - 1, day);
	let result = guess - tzOffset(guess, tz);
	result = guess - tzOffset(result, tz);
	return new Date(result).toISOString();
}

/** UTC ISO instant of Jan 1 00:00 of `year` in timezone `tz`. */
export function yearStartIso(year: number, tz: string): string {
	return localMidnightIso(year, 1, 1, tz);
}

export function isInYear(date: string, year: number): boolean {
	return date.startsWith(`${year}-`);
}

export function daysInYear(year: number): number {
	return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
}

/** 0-based index of a YYYY-MM-DD date within its year. */
export function dayOfYear(date: string): number {
	const [y, m, d] = date.split('-').map(Number);
	return (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000;
}

/** YYYY-MM-DD for a 0-based day index within `year`. */
export function dateFromDayOfYear(year: number, index: number): string {
	return new Date(Date.UTC(year, 0, 1) + index * 86_400_000).toISOString().slice(0, 10);
}
