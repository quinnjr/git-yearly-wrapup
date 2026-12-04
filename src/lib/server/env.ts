import { env } from 'cloudflare:workers';
import type { SessionEnv } from './session';
import { MIN_SECRET_LENGTH } from './crypto';

export function getEnv(): SessionEnv {
	const e = env as unknown as SessionEnv;
	if (typeof e.SESSION_SECRET !== 'string' || e.SESSION_SECRET.length < MIN_SECRET_LENGTH) {
		throw new Error(`SESSION_SECRET is missing or shorter than ${MIN_SECRET_LENGTH} characters`);
	}
	return e;
}
