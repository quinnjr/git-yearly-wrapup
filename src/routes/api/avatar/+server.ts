import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isProvider } from '#lib/types.ts';
import { peekTokens } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';
import { USER_AGENT } from '#lib/server/oauth.ts';
import { avatarResponse } from '#lib/server/headers.ts';

/** Same-origin proxy for the signed-in user's avatar, so the export canvas is not tainted. */
export const GET: RequestHandler = async ({ url, cookies, fetch }) => {
	const p = url.searchParams.get('provider') ?? '';
	if (!isProvider(p)) {
		error(404, 'Unknown provider');
	}
	const set = await peekTokens(cookies, getEnv(), p);
	if (!set?.user.avatarUrl || !/^https:\/\//.test(set.user.avatarUrl)) {
		error(404, 'No avatar');
	}
	const res = avatarResponse(
		await fetch(set.user.avatarUrl, { headers: { 'User-Agent': USER_AGENT } })
	);
	if (!res) {
		error(404, 'No avatar');
	}
	return res;
};
