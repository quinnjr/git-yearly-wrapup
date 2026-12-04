import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { PROVIDERS, type Provider, type PublicUser } from '#lib/types.ts';
import { getTokens } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';

export const GET: RequestHandler = async ({ cookies, fetch }) => {
	const env = getEnv();
	const providers = {} as Record<Provider, PublicUser | null>;
	for (const p of PROVIDERS) {
		const set = await getTokens(cookies, env, p, fetch);
		providers[p] = set ? { login: set.user.login, name: set.user.name, avatarUrl: `/api/avatar?provider=${p}` } : null;
	}
	return json({ providers }, { headers: { 'Cache-Control': 'no-store' } });
};
