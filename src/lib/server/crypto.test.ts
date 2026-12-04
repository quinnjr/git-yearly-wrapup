import { describe, it, expect } from 'vitest';
import { seal, unseal } from './crypto';

const SECRET = 'a-very-long-test-secret-value-1234567890';

describe('seal/unseal', () => {
	it('round-trips data', async () => {
		const token = await seal({ access: 'abc', n: 1 }, SECRET);
		expect(token).not.toContain('abc');
		expect(await unseal(token, SECRET)).toEqual({ access: 'abc', n: 1 });
	});
	it('returns null for tampered ciphertext', async () => {
		const token = await seal({ a: 1 }, SECRET);
		const last = token.at(-1) === 'A' ? 'B' : 'A';
		expect(await unseal(token.slice(0, -1) + last, SECRET)).toBeNull();
	});
	it('returns null for the wrong secret', async () => {
		const token = await seal({ a: 1 }, SECRET);
		expect(await unseal(token, 'another-secret-another-secret-123')).toBeNull();
	});
	it('returns null for garbage', async () => {
		expect(await unseal('not a token', SECRET)).toBeNull();
		expect(await unseal('', SECRET)).toBeNull();
	});
});
