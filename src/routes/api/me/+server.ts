import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { PROVIDERS, type Provider, type PublicUser } from '#lib/types.ts';
import { peekTokens } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';

export const GET: RequestHandler = async ({ cookies }) => {
	const env = getEnv();
	const providers = {} as Record<Provider, PublicUser | null>;
	for (const p of PROVIDERS) {
		const set = await peekTokens(cookies, env, p);
		providers[p] = set
			? { login: set.user.login, name: set.user.name, avatarUrl: `/api/avatar?provider=${p}` }
			: null;
	}
	return json({ providers }, { headers: { 'Cache-Control': 'no-store' } });
};
