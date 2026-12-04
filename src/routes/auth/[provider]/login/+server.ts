import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isProvider } from '#lib/types.ts';
import { authorizeUrl, clientCredentials, pkceChallenge } from '#lib/server/oauth.ts';
import { randomToken, seal } from '#lib/server/crypto.ts';
import { OAUTH_STATE_COOKIE, OAUTH_STATE_OPTS } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';

export const GET: RequestHandler = async ({ params, url, cookies }) => {
	const p = params.provider;
	if (!isProvider(p)) {
		error(404, 'Unknown provider');
	}
	const env = getEnv();
	const { id } = clientCredentials(p, env);
	if (!id) {
		error(503, `${p} sign-in is not configured`);
	}
	const state = randomToken();
	const verifier = randomToken(48);
	cookies.set(
		OAUTH_STATE_COOKIE(p),
		await seal({ state, verifier }, env.SESSION_SECRET),
		OAUTH_STATE_OPTS
	);
	redirect(
		302,
		authorizeUrl(p, {
			state,
			challenge: await pkceChallenge(verifier),
			redirectUri: `${url.origin}/auth/${p}/callback`,
			clientId: id
		}),
		{ external: ['https://github.com', 'https://gitlab.com', 'https://bitbucket.org'] }
	);
};
