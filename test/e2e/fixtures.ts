import { test as base } from '@playwright/test'

// The production build rate-limits sign-in to 3 attempts per 10 seconds per client IP.
// playwright.config.ts sets TRUSTED_IP_HEADER=x-e2e-client-ip so parallel tests get isolated buckets
// while X-Forwarded-For remains untrusted.
let counter = 0

export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use, testInfo) => {
    const id = testInfo.workerIndex * 1000 + ++counter
    await use({ ...extraHTTPHeaders, 'x-e2e-client-ip': `10.${testInfo.parallelIndex}.${Math.floor(id / 256) % 256}.${id % 256}` })
  }
})

export { expect } from '@playwright/test'
