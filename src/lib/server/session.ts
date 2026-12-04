import type { Cookies } from '@sveltejs/kit';
import type { Provider } from '../types';
import { seal, unseal } from './crypto';
import { needsRefresh, refreshToken, type OAuthEnv, type TokenSet } from './oauth';
import { ProviderError } from './budget';

export interface SessionEnv extends OAuthEnv {
	SESSION_SECRET: string;
}

const COOKIE: Record<Provider, string> = { github: 'wr_gh', gitlab: 'wr_gl', bitbucket: 'wr_bb' };
const COOKIE_OPTS = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' as const };

export function cookieName(p: Provider): string {
	return COOKIE[p];
}

export async function setTokens(
	cookies: Cookies,
	env: SessionEnv,
	p: Provider,
	set: TokenSet
): Promise<void> {
	cookies.set(COOKIE[p], await seal(set, env.SESSION_SECRET), { ...COOKIE_OPTS, maxAge: 86_400 });
}

export function clearTokens(cookies: Cookies, p: Provider): void {
	cookies.delete(COOKIE[p], COOKIE_OPTS);
}

/** Reads the provider's token set, refreshing it first when it is about to expire. */
export async function getTokens(
	cookies: Cookies,
	env: SessionEnv,
	p: Provider,
	f: typeof fetch
): Promise<TokenSet | null> {
	const raw = cookies.get(COOKIE[p]);
	if (!raw) {
		return null;
	}
	const set = await unseal<TokenSet>(raw, env.SESSION_SECRET);
	if (!set) {
		clearTokens(cookies, p);
		return null;
	}
	if (needsRefresh(set)) {
		if (!set.refresh) {
			clearTokens(cookies, p);
			return null;
		}
		try {
			const fresh = await refreshToken(p, set, env, f);
			await setTokens(cookies, env, p, fresh);
			return fresh;
		} catch (e) {
			if (e instanceof ProviderError && e.status === 401) {
				clearTokens(cookies, p);
				return null;
			}
			// Temporary failure at the token endpoint: keep the session, let the caller retry.
			throw e instanceof ProviderError ? e : new ProviderError(502);
		}
	}
	return set;
}

/**
 * Reads the token set without refreshing it (refreshing rotates GitLab's refresh token, so only
 * the serialized collect requests may do it). Null when signed out or unrecoverably expired.
 */
export async function peekTokens(
	cookies: Cookies,
	env: SessionEnv,
	p: Provider
): Promise<TokenSet | null> {
	const raw = cookies.get(COOKIE[p]);
	if (!raw) {
		return null;
	}
	const set = await unseal<TokenSet>(raw, env.SESSION_SECRET);
	if (!set || (needsRefresh(set) && !set.refresh)) {
		return null;
	}
	return set;
}

export const OAUTH_STATE_COOKIE = (p: Provider) => `wr_oauth_${p}`;
export const OAUTH_STATE_OPTS = { ...COOKIE_OPTS, maxAge: 600 };
