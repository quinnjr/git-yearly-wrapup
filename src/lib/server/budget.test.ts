import { describe, it, expect } from 'vitest';
import { budgetFetch, BudgetExceeded, providerJson, ProviderError } from './budget';

const ok = async () => new Response('{"a":1}', { status: 200 });

describe('budgetFetch', () => {
	it('allows exactly max calls then throws', async () => {
		const b = budgetFetch(ok as typeof fetch, 40);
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
	it('maps 401 and 403 to a 401 ProviderError', async () => {
		await expect(providerJson(new Response('', { status: 403 }))).rejects.toMatchObject({ status: 401 });
	});
	it('maps 429 with Retry-After', async () => {
		const err = await providerJson(new Response('', { status: 429, headers: { 'Retry-After': '17' } })).catch((e) => e);
		expect(err).toBeInstanceOf(ProviderError);
		expect(err).toMatchObject({ status: 429, retryAfter: 17 });
	});
	it('defaults retryAfter to 60', async () => {
		await expect(providerJson(new Response('', { status: 429 }))).rejects.toMatchObject({ retryAfter: 60 });
	});
	it('maps other failures to 502', async () => {
		await expect(providerJson(new Response('', { status: 500 }))).rejects.toMatchObject({ status: 502 });
	});
});
