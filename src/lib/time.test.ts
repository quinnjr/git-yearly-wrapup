import { describe, it, expect } from 'vitest';
import { localDate, yearStartIso, isInYear, daysInYear, dayOfYear } from './time';

describe('localDate', () => {
	it('buckets a UTC instant into the date in an east-of-UTC timezone', () => {
		// 2026-01-01T00:30 in Auckland (+13) is 2025-12-31T11:30Z
		expect(localDate('2025-12-31T11:30:00Z', 'Pacific/Auckland')).toBe('2026-01-01');
	});
	it('keeps the previous year for an instant just before local midnight', () => {
		expect(localDate('2025-12-31T10:59:00Z', 'Pacific/Auckland')).toBe('2025-12-31');
	});
	it('handles west-of-UTC timezones', () => {
		expect(localDate('2026-03-01T03:00:00Z', 'America/New_York')).toBe('2026-02-28');
	});
	it('falls back to UTC for an unknown timezone', () => {
		expect(localDate('2026-03-01T03:00:00Z', 'Not/AZone')).toBe('2026-03-01');
	});
});

describe('yearStartIso', () => {
	it('returns the UTC instant of local Jan 1 00:00', () => {
		expect(yearStartIso(2026, 'Pacific/Auckland')).toBe('2025-12-31T11:00:00.000Z');
		expect(yearStartIso(2026, 'America/New_York')).toBe('2026-01-01T05:00:00.000Z');
		expect(yearStartIso(2026, 'UTC')).toBe('2026-01-01T00:00:00.000Z');
	});
});

describe('isInYear / daysInYear / dayOfYear', () => {
	it('checks the year prefix', () => {
		expect(isInYear('2026-01-01', 2026)).toBe(true);
		expect(isInYear('2025-12-31', 2026)).toBe(false);
	});
	it('knows leap years', () => {
		expect(daysInYear(2028)).toBe(366);
		expect(daysInYear(2026)).toBe(365);
	});
	it('indexes days from 0', () => {
		expect(dayOfYear('2026-01-01')).toBe(0);
		expect(dayOfYear('2026-12-31')).toBe(364);
	});
});

describe('localDate performance (review #1)', () => {
	it('formats at most once per 15-minute bucket, not once per commit', async () => {
		const { vi } = await import('vitest');
		const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
		const base = Date.parse('2026-05-10T00:00:00Z');
		for (let i = 0; i < 4000; i++) {
			localDate(new Date(base + i * 30_000).toISOString(), 'Asia/Kathmandu');
		}
		// 4000 × 30s ≈ 33.3 hours → 134 fifteen-minute buckets
		expect(spy.mock.calls.length).toBeLessThanOrEqual(135);
		spy.mockRestore();
	});
	it('stays correct across a DST change', () => {
		// US DST starts 2026-03-08 07:00Z; 06:30Z is 01:30 EST, 07:30Z is 03:30 EDT — both Mar 8
		expect(localDate('2026-03-08T04:59:00Z', 'America/New_York')).toBe('2026-03-07');
		expect(localDate('2026-03-08T05:00:00Z', 'America/New_York')).toBe('2026-03-08');
		expect(localDate('2026-11-01T03:59:00Z', 'America/New_York')).toBe('2026-10-31');
		expect(localDate('2026-11-01T04:00:00Z', 'America/New_York')).toBe('2026-11-01');
		expect(localDate('2026-01-01T00:00:00+05:45', 'Asia/Kathmandu')).toBe('2026-01-01');
	});
});
