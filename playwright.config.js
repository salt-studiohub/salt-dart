import { defineConfig, devices } from '@playwright/test';

// End-to-end checks of the real screens, run against the offline demo (no Firebase needed).
//   npm run e2e                 run everything (desktop and phone)
//   PW_CHROMIUM=/path/to/chrome npm run e2e     use an already-installed Chrome
const exe = process.env.PW_CHROMIUM;
const launchOptions = exe ? { executablePath: exe, args: ['--no-sandbox'] } : {};
export default defineConfig({
  testDir: 'e2e',
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:5210', trace: 'off', launchOptions },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], launchOptions } },
  ],
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --port 5210 --strictPort',
    url: 'http://localhost:5210', reuseExistingServer: !process.env.CI, timeout: 60000,
    env: { VITE_DATA_ADAPTER: 'memory' },
  },
});
