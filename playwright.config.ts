import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const port = 3210
const viewport = { width: 1440, height: 900 }

export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  // Device presets set their own viewport, so it goes after the spread.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } }
  ],
  // Runs the production build from `pnpm build` against a freshly seeded database.
  webServer: {
    command: 'node scripts/reset-db.ts && NODE_ENV=production node .output/server/index.mjs',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    stdout: 'pipe',
    env: {
      HOST: '127.0.0.1',
      // Production deploys set it; without it the build issues __Secure- cookies, which WebKit drops on plain HTTP.
      BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
      PORT: String(port),
      BETTER_AUTH_SECRET: 'e2e-secret-that-is-long-enough-for-better-auth',
      DATABASE_PATH: join(tmpdir(), 'skeddy-e2e', 'skeddy.sqlite')
    }
  }
})
