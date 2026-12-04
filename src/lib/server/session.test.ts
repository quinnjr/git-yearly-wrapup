import { describe, it, expect } from 'vitest';
import type { Cookies } from '@sveltejs/kit';
import { getTokens, peekTokens, setTokens, type SessionEnv } from './session';
import { ProviderError } from './budget';

const env = {
	SESSION_SECRET: 'test-secret-test-secret-test-secret-1234',
	GITHUB_CLIENT_ID: 'a',
	GITHUB_CLIENT_SECRET: 'b',
	GITLAB_CLIENT_ID: 'c',
	GITLAB_CLIENT_SECRET: 'd',
	BITBUCKET_CLIENT_ID: 'e',
	BITBUCKET_CLIENT_SECRET: 'f'
} satisfies SessionEnv;

function jar(): Cookies & { store: Map<string, string> } {
	const store = new Map<string, string>();
	return {
		store,
		get: (n: string) => store.get(n),
		getAll: () => [...store].map(([name, value]) => ({ name, value })),
		set: (n: string, v: string) => void store.set(n, v),
		delete: (n: string) => void store.delete(n),
		serialize: () => ''
	} as unknown as Cookies & { store: Map<string, string> };
}

const user = { id: '1', login: 'u', name: 'U', avatarUrl: '' };
const expiring = { access: 'old', refresh: 'r1', expiresAt: Date.now() + 10_000, user };

describe('getTokens refresh failures (review #8)', () => {
	it('keeps the session and throws a retryable error when the token endpoint is down', async () => {
		const c = jar();
		await setTokens(c, env, 'gitlab', expiring);
		const f = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
		await expect(getTokens(c, env, 'gitlab', f)).rejects.toBeInstanceOf(ProviderError);
		expect(c.store.has('wr_gl')).toBe(true);
	});
	it('clears the session when the refresh token is rejected', async () => {
		const c = jar();
		await setTokens(c, env, 'gitlab', expiring);
		const f = (async () =>
			new Response('{"error":"invalid_grant"}', { status: 400 })) as unknown as typeof fetch;
		expect(await getTokens(c, env, 'gitlab', f)).toBeNull();
		expect(c.store.has('wr_gl')).toBe(false);
	});
	it('stores the rotated refresh token on success', async () => {
		const c = jar();
		await setTokens(c, env, 'gitlab', expiring);
		const f = (async () =>
			new Response(
				JSON.stringify({ access_token: 'new', refresh_token: 'r2', expires_in: 7200 })
			)) as unknown as typeof fetch;
		const set = await getTokens(c, env, 'gitlab', f);
		expect(set).toMatchObject({ access: 'new', refresh: 'r2' });
	});
});

describe('peekTokens (review #9)', () => {
	it('reads the user without refreshing, even when the access token is near expiry', async () => {
		const c = jar();
		await setTokens(c, env, 'gitlab', expiring);
		expect((await peekTokens(c, env, 'gitlab'))?.user.login).toBe('u');
	});
	it('reports an expired token without a refresh token as signed out', async () => {
		const c = jar();
		await setTokens(c, env, 'bitbucket', { access: 'x', expiresAt: Date.now() - 1000, user });
		expect(await peekTokens(c, env, 'bitbucket')).toBeNull();
	});
	it('returns null for garbage', async () => {
		const c = jar();
		c.store.set('wr_gh', 'garbage');
		expect(await peekTokens(c, env, 'github')).toBeNull();
	});
});
