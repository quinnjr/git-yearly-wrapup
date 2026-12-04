import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isProvider } from '#lib/types.ts';
import { exchangeCode } from '#lib/server/oauth.ts';
import { unseal } from '#lib/server/crypto.ts';
import { OAUTH_STATE_COOKIE, OAUTH_STATE_OPTS, setTokens } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';

export const GET: RequestHandler = async ({ params, url, cookies, fetch }) => {
	const p = params.provider;
	if (!isProvider(p)) {
		error(404, 'Unknown provider');
	}
	const env = getEnv();
	const stored = await unseal<{ state: string; verifier: string }>(
		cookies.get(OAUTH_STATE_COOKIE(p)) ?? '',
		env.SESSION_SECRET
	);
	cookies.delete(OAUTH_STATE_COOKIE(p), OAUTH_STATE_OPTS);
	if (url.searchParams.get('error')) {
		redirect(303, '/?denied=' + p);
	}
	const code = url.searchParams.get('code');
	if (!stored || !code || url.searchParams.get('state') !== stored.state) {
		error(400, 'Sign-in expired or was tampered with. Please try again.');
	}
	let set;
	try {
		set = await exchangeCode(
			p,
			{ code, verifier: stored.verifier, redirectUri: `${url.origin}/auth/${p}/callback` },
			env,
			fetch
		);
	} catch {
		error(502, `Could not complete ${p} sign-in. Please try again.`);
	}
	await setTokens(cookies, env, p, set);
	redirect(303, '/wrapup');
};
