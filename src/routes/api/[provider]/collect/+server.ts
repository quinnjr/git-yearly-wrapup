import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isProvider, type Provider, type CollectResponse } from '#lib/types.ts';
import { getTokens, clearTokens } from '#lib/server/session.ts';
import { getEnv } from '#lib/server/env.ts';
import { budgetFetch, ProviderError } from '#lib/server/budget.ts';
import { isValidTimeZone, localDate } from '#lib/time.ts';
import type { CollectCtx } from '#lib/server/collect/ctx.ts';
import { collectGithub } from '#lib/server/collect/github.ts';

const COLLECTORS: Partial<Record<Provider, (ctx: CollectCtx) => Promise<CollectResponse>>> = {
	github: collectGithub
};

export const POST: RequestHandler = async ({ params, request, cookies, fetch }) => {
	const p = params.provider;
	const collector = isProvider(p) ? COLLECTORS[p] : undefined;
	if (!isProvider(p) || !collector) {
		error(404, 'Unknown provider');
	}
	const body = (await request.json().catch(() => ({}))) as { cursor?: unknown; tz?: unknown };
	const tz = typeof body.tz === 'string' && isValidTimeZone(body.tz) ? body.tz : 'UTC';
	const cursor = typeof body.cursor === 'string' ? body.cursor : null;

	const set = await getTokens(cookies, getEnv(), p, fetch);
	if (!set) {
		return json({ error: 'reconnect' }, { status: 401 });
	}
	const now = new Date();
	const year = Number(localDate(now.toISOString(), tz).slice(0, 4));
	const budget = budgetFetch(fetch, 40);
	try {
		const res = await collector({ token: set.access, user: set.user, tz, year, now, cursor, fetch: budget.fetch });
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
