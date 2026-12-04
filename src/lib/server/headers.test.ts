import { describe, it, expect } from 'vitest';
import { avatarResponse, withSecurityHeaders } from './headers';

describe('avatarResponse (#13)', () => {
	it('passes raster images with hardening headers', async () => {
		const res = avatarResponse(new Response('x', { headers: { 'Content-Type': 'image/png' } }));
		expect(res?.headers.get('Content-Type')).toBe('image/png');
		expect(res?.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(res?.headers.get('Content-Security-Policy')).toBe("default-src 'none'");
	});
	it('rejects SVG and non-images', () => {
		expect(
			avatarResponse(new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }))
		).toBeNull();
		expect(
			avatarResponse(new Response('x', { headers: { 'Content-Type': 'text/html' } }))
		).toBeNull();
		expect(
			avatarResponse(new Response('x', { status: 404, headers: { 'Content-Type': 'image/png' } }))
		).toBeNull();
	});
});

describe('withSecurityHeaders (#14)', () => {
	it('adds anti-framing and sniffing headers', () => {
		const res = withSecurityHeaders(new Response('ok'));
		expect(res.headers.get('X-Frame-Options')).toBe('DENY');
		expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
		expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
	});
});
