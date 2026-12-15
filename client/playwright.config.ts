import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the dev servers with the seeded demo database:
 *   npm run db:seed --workspace server   (resets demo data)
 *   npm run test:e2e --workspace client
 * The API (port 4000) and Vite (port 5173) are started automatically if not already running.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(process.env.PW_CHROME_PATH && { launchOptions: { executablePath: process.env.PW_CHROME_PATH } }) },
    },
  ],
  webServer: [
    { command: 'npm run dev --workspace server', cwd: '..', url: 'http://localhost:4000/health', reuseExistingServer: true, timeout: 60_000 },
    { command: 'npm run dev --workspace client', cwd: '..', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60_000 },
  ],
});
