import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	timeout: 60_000,
	use: { baseURL: 'http://localhost:5199', acceptDownloads: true },
	webServer: {
		command: 'pnpm dev --port 5199 --strictPort',
		url: 'http://localhost:5199',
		reuseExistingServer: true,
		timeout: 120_000
	}
});
