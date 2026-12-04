import { describe, it, expect } from 'vitest';
import { budgetFetch, BudgetExceeded, providerJson, ProviderError } from './budget';

const ok = async () => new Response('{"a":1}', { status: 200 });

describe('budgetFetch', () => {
	it('allows exactly max calls then throws', async () => {
		const b = budgetFetch(ok, 40);
		for (let i = 0; i < 40; i++) {
			await b.fetch('https://x');
		}
		expect(b.remaining()).toBe(0);
		await expect(b.fetch('https://x')).rejects.toBeInstanceOf(BudgetExceeded);
	});
});

describe('providerJson', () => {
	it('parses a 200', async () => {
		expect(await providerJson(new Response('{"a":1}'))).toEqual({ a: 1 });
	});
	it('maps 401 to a 401 ProviderError', async () => {
		await expect(providerJson(new Response('', { status: 401 }))).rejects.toMatchObject({
			status: 401
		});
	});
	it('maps 429 with Retry-After', async () => {
		const err = await providerJson(
			new Response('', { status: 429, headers: { 'Retry-After': '17' } })
		).catch((e) => e);
		expect(err).toBeInstanceOf(ProviderError);
		expect(err).toMatchObject({ status: 429, retryAfter: 17 });
	});
	it('defaults retryAfter to 60', async () => {
		await expect(providerJson(new Response('', { status: 429 }))).rejects.toMatchObject({
			retryAfter: 60
		});
	});
	it('maps other failures to 502', async () => {
		await expect(providerJson(new Response('', { status: 500 }))).rejects.toMatchObject({
			status: 502
		});
	});
});

describe('providerJson 403 handling (review #7)', () => {
	it('maps a 403 with Retry-After to 429', async () => {
		await expect(
			providerJson(new Response('', { status: 403, headers: { 'Retry-After': '30' } }))
		).rejects.toMatchObject({ status: 429, retryAfter: 30 });
	});
	it('maps a 403 with x-ratelimit-remaining: 0 to 429 using x-ratelimit-reset', async () => {
		const reset = Math.floor(Date.now() / 1000) + 120;
		const err = (await providerJson(
			new Response('', {
				status: 403,
				headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }
			})
		).catch((e: unknown) => e)) as ProviderError;
		expect(err.status).toBe(429);
		expect(err.retryAfter).toBeGreaterThan(100);
		expect(err.retryAfter).toBeLessThanOrEqual(121);
	});
	it('maps a plain 403 to 502 (configuration problem, not a logout)', async () => {
		await expect(providerJson(new Response('', { status: 403 }))).rejects.toMatchObject({
			status: 502
		});
	});
});
