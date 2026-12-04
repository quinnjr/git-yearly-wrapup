import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isProvider, type Provider, type CollectResponse } from '#lib/types.ts';
import { getTokens, clearTokens } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';
import { budgetFetch, ProviderError } from '#lib/server/budget.ts';
import { isValidTimeZone, localDate } from '#lib/time.ts';
import type { CollectCtx } from '#lib/server/collect/ctx.ts';
import { collectGithub } from '#lib/server/collect/github.ts';
import { collectGitlab } from '#lib/server/collect/gitlab.ts';
import { collectBitbucket } from '#lib/server/collect/bitbucket.ts';

const COLLECTORS: Record<Provider, (ctx: CollectCtx) => Promise<CollectResponse>> = {
	github: collectGithub,
	gitlab: collectGitlab,
	bitbucket: collectBitbucket
};

export const POST: RequestHandler = async ({ params, request, cookies, fetch }) => {
	const p = params.provider;
	if (!isProvider(p)) {
		error(404, 'Unknown provider');
	}
	const body = (await request.json().catch(() => ({}))) as { cursor?: unknown; tz?: unknown };
	const tz = typeof body.tz === 'string' && isValidTimeZone(body.tz) ? body.tz : 'UTC';
	const cursor = typeof body.cursor === 'string' ? body.cursor : null;

	const now = new Date();
	const year = Number(localDate(now.toISOString(), tz).slice(0, 4));
	// 40 budgeted calls + at most 1 token refresh = 41, under the free plan's 50 subrequests.
	const budget = budgetFetch(fetch, 40);
	try {
		const set = await getTokens(cookies, getEnv(), p, fetch);
		if (!set) {
			return json({ error: 'reconnect' }, { status: 401 });
		}
		const res = await COLLECTORS[p]({
			token: set.access,
			user: set.user,
			tz,
			year,
			now,
			cursor,
			fetch: budget.fetch,
			remaining: budget.remaining
		});
		return json(res, { headers: { 'Cache-Control': 'no-store' } });
	} catch (e) {
		if (e instanceof ProviderError && e.status === 401) {
			clearTokens(cookies, p);
			return json({ error: 'reconnect' }, { status: 401 });
		}
		if (e instanceof ProviderError && e.status === 429) {
			return json({ error: 'rate_limited', retryAfter: e.retryAfter ?? 60 }, { status: 429 });
		}
		console.error(`collect ${p} failed`, e instanceof Error ? e.message : 'unknown');
		return json({ error: 'upstream' }, { status: 502 });
	}
};
