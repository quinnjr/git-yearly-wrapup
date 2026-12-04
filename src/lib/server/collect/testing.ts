/** Test helper: a fetch that routes by URL and records calls. */
export function routeFetch(handler: (url: URL) => unknown): {
	fetch: typeof fetch;
	calls: string[];
} {
	const calls: string[] = [];
	const f = (async (input: string | URL) => {
		const url = new URL(String(input));
		calls.push(url.pathname + url.search);
		const out = handler(url);
		if (out instanceof Response) {
			return out;
		}
		if (out === undefined) {
			return new Response('not found', { status: 404 });
		}
		const { headers, body } = (out as { __headers?: Record<string, string> }).__headers
			? {
					headers: (out as { __headers: Record<string, string> }).__headers,
					body: (out as { body: unknown }).body
				}
			: { headers: {}, body: out };
		return new Response(JSON.stringify(body), { headers });
	}) as unknown as typeof fetch;
	return { fetch: f, calls };
}

export function withHeaders(body: unknown, headers: Record<string, string>) {
	return { __headers: headers, body };
}
