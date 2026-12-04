import { env } from 'cloudflare:workers';
import type { SessionEnv } from './session';

export function getEnv(): SessionEnv {
	return env as unknown as SessionEnv;
}
