import { defineConfig } from '@playwright/test'
import { chromePath, gpuArgs } from './scripts/chrome.mjs'

// Tests run against the production build (`npm run build`), served by
// `vite preview`. BASE_URL targets something already running instead, such
// as `npm run dev`.
const port = Number(process.env.PORT || 4180)
const baseURL = process.env.BASE_URL || `http://localhost:${port}`

// The scene needs a real graphics card. With CHROME=1 the installed Chrome
// is used instead of Playwright's own Chromium; the flags that reach the
// card on each system are in scripts/chrome.mjs.
const useChrome = process.env.CHROME === '1' && !!chromePath

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    launchOptions: {
      ...(useChrome ? { executablePath: chromePath } : {}),
      args: gpuArgs
    }
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'tablet', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } }
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
      command: `npx vite preview --port ${port} --strictPort`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000
    }
})
