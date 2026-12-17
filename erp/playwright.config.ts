import { defineConfig } from '@playwright/test';

const PORT = 5199;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // The dev server rebuilds the in-browser mock data on each load; late in a long single-worker run that can take
  // longer than the 5 s default, so assertions get 10 s.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // The Vite dev server becomes startup-bound when four cold browser contexts request all lazy chunks at once on Windows.
  workers: process.platform === 'win32' ? 1 : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Uses the installed Chrome, so no browser download is needed. Drop this line after `npx playwright install`.
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure'
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
});
