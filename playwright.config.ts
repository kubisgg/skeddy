import { defineConfig, devices } from '@playwright/test'
import { insecureOrigin, port } from './test/e2e/server.ts'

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
  // Runs the production build from `pnpm build` against a freshly seeded database (see test/e2e/start-server.ts).
  webServer: {
    command: 'node test/e2e/start-server.ts',
    url: `http://127.0.0.1:${port}`,
    // A server already on the port could be a dev server with its own database, so the run never reuses one.
    reuseExistingServer: false,
    stdout: 'pipe',
    env: {
      // Nitro prefers the NITRO_ variables over HOST and PORT, so these win over anything inherited.
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: String(port),
      // Required when starting the built server so Better Auth derives the Secure cookie flag from this HTTP origin.
      BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
      BETTER_AUTH_SECRET: 'e2e-secret-that-is-long-enough-for-better-auth',
      // The clipboard test opens the app under this name, because 127.0.0.1 counts as a secure context.
      BETTER_AUTH_TRUSTED_ORIGINS: insecureOrigin,
      // Dedicated header for parallel test isolation; keeps X-Forwarded-For untrusted.
      TRUSTED_IP_HEADER: 'x-e2e-client-ip'
    },
    // SIGTERM instead of the default SIGKILL lets the launcher delete its database.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 }
  }
})
