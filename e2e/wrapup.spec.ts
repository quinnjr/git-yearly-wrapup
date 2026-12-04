import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/** Width/height from a baseline or progressive JPEG's SOF marker. */
function jpegSize(buf: Buffer): { width: number; height: number } {
	expect(buf.subarray(0, 2).toString('hex')).toBe('ffd8');
	let i = 2;
	while (i < buf.length) {
		const marker = buf[i + 1];
		const len = buf.readUInt16BE(i + 2);
		if (marker >= 0xc0 && marker <= 0xc3) {
			return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
		}
		i += 2 + len;
	}
	throw new Error('no SOF marker');
}

const year = new Date().getFullYear();
const AVATAR = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

async function mockApis(page: Page) {
	await page.route('**/api/me', (r) =>
		r.fulfill({
			json: {
				providers: {
					github: {
						login: 'mira-k',
						name: 'Mira Kowalczyk',
						avatarUrl: '/api/avatar?provider=github'
					},
					gitlab: null,
					bitbucket: { login: 'mirak', name: 'Mira K', avatarUrl: '/api/avatar?provider=bitbucket' }
				}
			}
		})
	);
	await page.route('**/api/avatar**', (r) => r.fulfill({ body: AVATAR, contentType: 'image/png' }));
	await page.route('**/api/github/collect', (r) =>
		r.fulfill({
			json: {
				days: [
					{ date: `${year}-01-02`, repo: 'github:1', count: 6 },
					{ date: `${year}-01-03`, repo: 'github:1', count: 3 }
				],
				repos: [
					{
						key: 'github:1',
						provider: 'github',
						name: 'mira-k/kiln-timer',
						private: false,
						language: 'Rust'
					}
				],
				privateContributions: 41,
				next: null,
				progress: { done: 1, total: 1, label: '' }
			}
		})
	);
	let bbCalls = 0;
	await page.route('**/api/bitbucket/collect', (r) => {
		bbCalls++;
		if (bbCalls === 1) {
			return r.fulfill({ status: 429, json: { error: 'rate_limited', retryAfter: 1 } });
		}
		return r.fulfill({
			json: {
				days: [{ date: `${year}-01-03`, repo: 'bitbucket:{a}', count: 4 }],
				repos: [
					{
						key: 'bitbucket:{a}',
						provider: 'bitbucket',
						name: 'glazeworks/secret-sauce',
						private: true,
						language: 'Go'
					}
				],
				next: null,
				progress: { done: 1, total: 1, label: '' }
			}
		});
	});
}

test('collects, renders the card and downloads a 1080×1350 JPEG', async ({ page }) => {
	await mockApis(page);
	await page.goto('/wrapup');
	await expect(page.getByText('Rate limited')).toBeVisible();
	const card = page.getByLabel('Your card');
	await expect(card.getByText('13', { exact: true })).toBeVisible({ timeout: 15_000 });
	await expect(card.getByText('Private repo')).toBeVisible();
	await expect(card.getByText('glazeworks/secret-sauce')).toHaveCount(0);
	await expect(card.getByText('+41 private GitHub contributions')).toBeVisible();
	if (process.env.WR_SAVE_DIR) {
		await page.setViewportSize({ width: 1440, height: 1000 });
		await page.screenshot({ path: `${process.env.WR_SAVE_DIR}/wrapup-page.png` });
	}

	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Download .jpg' }).click()
	]);
	expect(download.suggestedFilename()).toBe(`git-yearly-wrap-up-${year}-portrait.jpg`);
	const path = process.env.WR_SAVE_DIR
		? `${process.env.WR_SAVE_DIR}/portrait.jpg`
		: await download.path();
	if (process.env.WR_SAVE_DIR) {
		await download.saveAs(path);
	}
	expect(jpegSize(await readFile(path))).toEqual({ width: 1080, height: 1350 });
});

test('landscape export is 1200×675 and private names can be revealed', async ({ page }) => {
	await mockApis(page);
	await page.goto('/wrapup');
	const card = page.getByLabel('Your card');
	await expect(card.getByText('13', { exact: true })).toBeVisible({ timeout: 15_000 });
	await page.getByRole('radio', { name: /Landscape/ }).click();
	await page.getByLabel('Show private repo names').check();
	await expect(card.getByText('glazeworks/secret-sauce')).toBeVisible();
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Download .jpg' }).click()
	]);
	const path = process.env.WR_SAVE_DIR
		? `${process.env.WR_SAVE_DIR}/landscape.jpg`
		: await download.path();
	if (process.env.WR_SAVE_DIR) {
		await download.saveAs(path);
	}
	expect(jpegSize(await readFile(path))).toEqual({ width: 1200, height: 675 });
});

test('redirects to the landing page when nothing is connected', async ({ page }) => {
	await page.route('**/api/me', (r) =>
		r.fulfill({ json: { providers: { github: null, gitlab: null, bitbucket: null } } })
	);
	await page.goto('/wrapup');
	await expect(page).toHaveURL(/\/$/);
});

test('shows an error panel instead of a 0-commit card when every provider fails (#2)', async ({
	page
}) => {
	await page.route('**/api/me', (r) =>
		r.fulfill({
			json: {
				providers: {
					github: { login: 'mira-k', name: 'Mira', avatarUrl: '/api/avatar?provider=github' },
					gitlab: null,
					bitbucket: null
				}
			}
		})
	);
	await page.route('**/api/github/collect', (r) =>
		r.fulfill({ status: 401, json: { error: 'reconnect' } })
	);
	await page.goto('/wrapup');
	await expect(page.getByText('Nothing to show yet')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download .jpg' })).toHaveCount(0);
});

test('the card only credits providers that loaded (#2)', async ({ page }) => {
	await mockApis(page);
	await page.route('**/api/me', (r) =>
		r.fulfill({
			json: {
				providers: {
					github: {
						login: 'mira-k',
						name: 'Mira Kowalczyk',
						avatarUrl: '/api/avatar?provider=github'
					},
					gitlab: { login: 'mira.gl', name: 'Mira', avatarUrl: '/api/avatar?provider=gitlab' },
					bitbucket: null
				}
			}
		})
	);
	await page.route('**/api/gitlab/collect', (r) =>
		r.fulfill({ status: 401, json: { error: 'reconnect' } })
	);
	await page.goto('/wrapup');
	const card = page.getByLabel('Your card');
	await expect(card.getByText('mira-k', { exact: true })).toBeVisible({ timeout: 15_000 });
	await expect(card.getByText('mira.gl', { exact: true })).toHaveCount(0);
});

test('connecting another provider only collects the new one (#3)', async ({ page }) => {
	await mockApis(page);
	let githubCalls = 0;
	page.on('request', (req) => {
		if (req.url().includes('/api/github/collect')) {
			githubCalls++;
		}
	});
	await page.goto('/wrapup');
	await expect(page.getByLabel('Your card').getByText('13', { exact: true })).toBeVisible({
		timeout: 15_000
	});
	await page.route('**/api/me', (r) =>
		r.fulfill({
			json: {
				providers: {
					github: {
						login: 'mira-k',
						name: 'Mira Kowalczyk',
						avatarUrl: '/api/avatar?provider=github'
					},
					gitlab: { login: 'mira.gl', name: 'Mira', avatarUrl: '/api/avatar?provider=gitlab' },
					bitbucket: { login: 'mirak', name: 'Mira K', avatarUrl: '/api/avatar?provider=bitbucket' }
				}
			}
		})
	);
	await page.route('**/api/gitlab/collect', (r) =>
		r.fulfill({
			json: {
				days: [{ date: `${year}-02-02`, repo: 'gitlab:9', count: 7 }],
				repos: [],
				next: null,
				progress: { done: 1, total: 1, label: '' }
			}
		})
	);
	await page.reload();
	await expect(page.getByLabel('Your card').getByText('20', { exact: true })).toBeVisible({
		timeout: 15_000
	});
	expect(githubCalls).toBe(1);
});

test('pages are served with anti-framing security headers (#14)', async ({ request }) => {
	const res = await request.get('/');
	expect(res.headers()['x-frame-options']).toBe('DENY');
	expect(res.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
	expect(res.headers()['x-content-type-options']).toBe('nosniff');
});
