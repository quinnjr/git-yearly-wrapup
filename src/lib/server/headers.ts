const RASTER = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

/** Wraps an upstream avatar response, allowing only raster images. Null = reject. */
export function avatarResponse(upstream: Response): Response | null {
	const type = (upstream.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
	if (!upstream.ok || !RASTER.has(type)) {
		return null;
	}
	return new Response(upstream.body, {
		headers: {
			'Content-Type': type,
			'Cache-Control': 'private, max-age=3600',
			'X-Content-Type-Options': 'nosniff',
			'Content-Security-Policy': "default-src 'none'"
		}
	});
}

/** Baseline security headers for every response. */
export function withSecurityHeaders(res: Response): Response {
	const set = (k: string, v: string) => {
		if (!res.headers.has(k)) {
			res.headers.set(k, v);
		}
	};
	try {
		set('X-Frame-Options', 'DENY');
		set(
			'Content-Security-Policy',
			"frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
		);
		set('X-Content-Type-Options', 'nosniff');
		set('Referrer-Policy', 'strict-origin-when-cross-origin');
		return res;
	} catch {
		// Immutable headers (e.g. a fetched response): copy into a new Response.
		return withSecurityHeaders(new Response(res.body, res));
	}
}
