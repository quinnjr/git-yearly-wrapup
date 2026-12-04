import type { Provider } from '../types';
import { b64url } from './crypto';
import { ProviderError, providerJson } from './budget';

export const USER_AGENT = 'git-yearly-wrapup';

export interface TokenUser {
	id: string;
	login: string;
	name: string;
	avatarUrl: string;
}

export interface TokenSet {
	access: string;
	refresh?: string;
	/** epoch ms */
	expiresAt?: number;
	user: TokenUser;
}

export interface OAuthEnv {
	GITHUB_CLIENT_ID: string;
	GITHUB_CLIENT_SECRET: string;
	GITLAB_CLIENT_ID: string;
	GITLAB_CLIENT_SECRET: string;
	BITBUCKET_CLIENT_ID: string;
	BITBUCKET_CLIENT_SECRET: string;
}

interface OAuthConfig {
	authorize: string;
	token: string;
	scope: string | null;
	pkce: boolean;
}

const CONFIG: Record<Provider, OAuthConfig> = {
	github: {
		authorize: 'https://github.com/login/oauth/authorize',
		token: 'https://github.com/login/oauth/access_token',
		scope: 'read:user',
		pkce: true
	},
	gitlab: {
		authorize: 'https://gitlab.com/oauth/authorize',
		token: 'https://gitlab.com/oauth/token',
		scope: 'read_api read_user',
		pkce: true
	},
	bitbucket: {
		// Bitbucket scopes (account, email, repository) are set on the OAuth consumer.
		authorize: 'https://bitbucket.org/site/oauth2/authorize',
		token: 'https://bitbucket.org/site/oauth2/access_token',
		scope: null,
		pkce: false
	}
};

export function usesPkce(p: Provider): boolean {
	return CONFIG[p].pkce;
}

export function clientCredentials(p: Provider, env: OAuthEnv): { id: string; secret: string } {
	const prefix = p.toUpperCase() as 'GITHUB' | 'GITLAB' | 'BITBUCKET';
	return { id: env[`${prefix}_CLIENT_ID`], secret: env[`${prefix}_CLIENT_SECRET`] };
}

export function authorizeUrl(
	p: Provider,
	o: { state: string; challenge: string; redirectUri: string; clientId: string }
): string {
	const c = CONFIG[p];
	const u = new URL(c.authorize);
	u.searchParams.set('client_id', o.clientId);
	u.searchParams.set('response_type', 'code');
	u.searchParams.set('state', o.state);
	if (p !== 'bitbucket') {
		u.searchParams.set('redirect_uri', o.redirectUri);
	}
	if (c.scope) {
		u.searchParams.set('scope', c.scope);
	}
	if (c.pkce) {
		u.searchParams.set('code_challenge', o.challenge);
		u.searchParams.set('code_challenge_method', 'S256');
	}
	return u.toString();
}

export async function pkceChallenge(verifier: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	return b64url(new Uint8Array(digest));
}

export function needsRefresh(set: { expiresAt?: number }, now = Date.now()): boolean {
	return set.expiresAt !== undefined && set.expiresAt - now < 120_000;
}

interface RawToken {
	access_token?: string;
	refresh_token?: string;
	expires_in?: number;
	error?: string;
}

async function tokenRequest(
	p: Provider,
	params: Record<string, string>,
	env: OAuthEnv,
	f: typeof fetch
): Promise<RawToken> {
	const { id, secret } = clientCredentials(p, env);
	const headers: Record<string, string> = {
		Accept: 'application/json',
		'Content-Type': 'application/x-www-form-urlencoded',
		'User-Agent': USER_AGENT
	};
	const body = new URLSearchParams(params);
	if (p === 'bitbucket') {
		headers.Authorization = `Basic ${btoa(`${id}:${secret}`)}`;
	} else {
		body.set('client_id', id);
		body.set('client_secret', secret);
	}
	const res = await f(CONFIG[p].token, { method: 'POST', headers, body });
	if (res.status === 400 || res.status === 401) {
		// invalid_grant / revoked refresh token: the session cannot be recovered.
		throw new ProviderError(401);
	}
	const raw = await providerJson<RawToken>(res);
	if (!raw.access_token) {
		throw new Error(`Token exchange failed: ${raw.error ?? 'no access_token'}`);
	}
	return raw;
}

function toTokenSet(raw: RawToken, user: TokenUser, now: number): TokenSet {
	return {
		access: raw.access_token!,
		refresh: raw.refresh_token,
		expiresAt: raw.expires_in ? now + raw.expires_in * 1000 : undefined,
		user
	};
}

export async function exchangeCode(
	p: Provider,
	o: { code: string; verifier: string; redirectUri: string },
	env: OAuthEnv,
	f: typeof fetch
): Promise<TokenSet> {
	const params: Record<string, string> = { grant_type: 'authorization_code', code: o.code };
	if (p !== 'bitbucket') {
		params.redirect_uri = o.redirectUri;
	}
	if (CONFIG[p].pkce) {
		params.code_verifier = o.verifier;
	}
	const raw = await tokenRequest(p, params, env, f);
	const user = await fetchUser(p, raw.access_token!, f);
	return toTokenSet(raw, user, Date.now());
}

export async function refreshToken(
	p: Provider,
	set: TokenSet,
	env: OAuthEnv,
	f: typeof fetch
): Promise<TokenSet> {
	if (!set.refresh) {
		return set;
	}
	const raw = await tokenRequest(
		p,
		{ grant_type: 'refresh_token', refresh_token: set.refresh },
		env,
		f
	);
	return toTokenSet({ refresh_token: set.refresh, ...raw }, set.user, Date.now());
}

export function authHeaders(access: string): Record<string, string> {
	return {
		Authorization: `Bearer ${access}`,
		Accept: 'application/json',
		'User-Agent': USER_AGENT
	};
}

export async function fetchUser(p: Provider, access: string, f: typeof fetch): Promise<TokenUser> {
	const headers = authHeaders(access);
	if (p === 'github') {
		const u = await providerJson<{
			id: number;
			login: string;
			name: string | null;
			avatar_url: string;
		}>(await f('https://api.github.com/user', { headers }));
		return { id: String(u.id), login: u.login, name: u.name ?? u.login, avatarUrl: u.avatar_url };
	}
	if (p === 'gitlab') {
		const u = await providerJson<{
			id: number;
			username: string;
			name: string;
			avatar_url: string | null;
		}>(await f('https://gitlab.com/api/v4/user', { headers }));
		return {
			id: String(u.id),
			login: u.username,
			name: u.name || u.username,
			avatarUrl: u.avatar_url ?? ''
		};
	}
	const u = await providerJson<{
		uuid: string;
		username: string;
		display_name: string;
		links: { avatar: { href: string } };
	}>(await f('https://api.bitbucket.org/2.0/user', { headers }));
	return {
		id: u.uuid,
		login: u.username,
		name: u.display_name || u.username,
		avatarUrl: u.links?.avatar?.href ?? ''
	};
}
