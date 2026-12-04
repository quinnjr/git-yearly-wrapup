import { describe, it, expect } from 'vitest';
import { authorizeUrl, needsRefresh, pkceChallenge } from './oauth';

const base = {
	state: 'st8',
	challenge: 'chal',
	redirectUri: 'https://x.dev/auth/github/callback',
	clientId: 'cid'
};

describe('authorizeUrl', () => {
	it('builds the GitHub URL with read:user scope, state and PKCE', () => {
		const u = new URL(authorizeUrl('github', base));
		expect(u.origin + u.pathname).toBe('https://github.com/login/oauth/authorize');
		expect(u.searchParams.get('scope')).toBe('read:user');
		expect(u.searchParams.get('state')).toBe('st8');
		expect(u.searchParams.get('code_challenge')).toBe('chal');
		expect(u.searchParams.get('code_challenge_method')).toBe('S256');
		expect(u.searchParams.get('client_id')).toBe('cid');
	});
	it('builds the GitLab URL with read_api read_user', () => {
		const u = new URL(authorizeUrl('gitlab', base));
		expect(u.origin + u.pathname).toBe('https://gitlab.com/oauth/authorize');
		expect(u.searchParams.get('scope')).toBe('read_api read_user');
		expect(u.searchParams.get('response_type')).toBe('code');
		expect(u.searchParams.get('code_challenge_method')).toBe('S256');
	});
	it('builds the Bitbucket URL without PKCE params', () => {
		const u = new URL(authorizeUrl('bitbucket', base));
		expect(u.origin + u.pathname).toBe('https://bitbucket.org/site/oauth2/authorize');
		expect(u.searchParams.get('code_challenge')).toBeNull();
		expect(u.searchParams.get('response_type')).toBe('code');
	});
});

describe('needsRefresh', () => {
	const now = 1_000_000_000_000;
	it('is true within two minutes of expiry', () => {
		expect(needsRefresh({ expiresAt: now + 60_000 }, now)).toBe(true);
	});
	it('is false with ten minutes left', () => {
		expect(needsRefresh({ expiresAt: now + 600_000 }, now)).toBe(false);
	});
	it('is false when the token never expires', () => {
		expect(needsRefresh({}, now)).toBe(false);
	});
});

describe('pkceChallenge', () => {
	it('matches the RFC 7636 example', async () => {
		expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
			'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
		);
	});
});
