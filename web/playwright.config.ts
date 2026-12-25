import { defineConfig } from '@playwright/test'

const baseURL = 'http://localhost:8788'
const adminURL = 'http://127.0.0.1:8788'
// Pisahkan setiap eksekusi agar produk dari tes terputus tidak masuk ke tes berikutnya.
const db = '--local --config wrangler.local.jsonc --persist-to .wrangler/e2e/run-' + Date.now()

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 940 } } },
    {
      name: 'hp',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      },
    },
  ],
  webServer: {
    command: [
      'wrangler d1 migrations apply DB ' + db,
      'wrangler d1 execute DB ' + db + ' --file dev/owner.sql',
      'wrangler dev ' +
        db +
        ' --port 8788 --var PUBLIC_ORIGIN:' +
        baseURL +
        ' --var ADMIN_ORIGIN:' +
        adminURL +
        ' --show-interactive-dev-session=false',
    ].join(' && '),
    url: baseURL + '/api/storefront',
    reuseExistingServer: false,
    timeout: 90000,
    env: { WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
  },
})
