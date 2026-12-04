import type { Handle } from '@sveltejs/kit/hooks';
import { withSecurityHeaders } from '#lib/server/headers.ts';

export const handle: Handle = async ({ event, resolve }) =>
	withSecurityHeaders(await resolve(event));
