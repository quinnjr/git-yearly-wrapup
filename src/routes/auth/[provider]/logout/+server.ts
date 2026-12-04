import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isProvider } from '#lib/types.ts';
import { clearTokens } from '#lib/server/session.ts';

export const POST: RequestHandler = async ({ params, cookies }) => {
	if (!isProvider(params.provider)) {
		error(404, 'Unknown provider');
	}
	clearTokens(cookies, params.provider);
	return json({ ok: true });
};
