const enc = new TextEncoder();
const dec = new TextDecoder();
const keys = new Map<string, Promise<CryptoKey>>();

export function b64url(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) {
		s += String.fromCharCode(b);
	}
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): Uint8Array<ArrayBuffer> {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

export const MIN_SECRET_LENGTH = 32;

function key(secret: string): Promise<CryptoKey> {
	if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) {
		return Promise.reject(
			new Error(`SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters`)
		);
	}
	let k = keys.get(secret);
	if (!k) {
		k = crypto.subtle
			.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey'])
			.then((base) =>
				crypto.subtle.deriveKey(
					{
						name: 'HKDF',
						hash: 'SHA-256',
						salt: enc.encode('git-yearly-wrapup'),
						info: enc.encode('session-cookie-v1')
					},
					base,
					{ name: 'AES-GCM', length: 256 },
					false,
					['encrypt', 'decrypt']
				)
			);
		keys.set(secret, k);
	}
	return k;
}

/** AES-GCM seal → `<iv>.<ciphertext>` in base64url. */
export async function seal(data: unknown, secret: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await key(secret),
		enc.encode(JSON.stringify(data))
	);
	return `${b64url(iv)}.${b64url(new Uint8Array(ct))}`;
}

/** Returns null for anything that is not a valid token sealed with `secret`. */
export async function unseal<T>(token: string, secret: string): Promise<T | null> {
	try {
		const [iv, ct] = token.split('.');
		if (!iv || !ct) {
			return null;
		}
		const pt = await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: unb64url(iv) },
			await key(secret),
			unb64url(ct)
		);
		return JSON.parse(dec.decode(pt)) as T;
	} catch {
		return null;
	}
}

export function randomToken(bytes = 32): string {
	return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
