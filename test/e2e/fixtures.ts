import { test as base } from '@playwright/test'

// The production build rate-limits sign-in to 3 attempts per 10 seconds per client IP, which Better Auth
// reads from X-Forwarded-For. A unique address per test keeps parallel tests out of each other's limit.
let counter = 0

export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use, testInfo) => {
    const id = testInfo.workerIndex * 1000 + ++counter
    await use({ ...extraHTTPHeaders, 'x-forwarded-for': `10.${testInfo.parallelIndex}.${Math.floor(id / 256) % 256}.${id % 256}` })
  }
})

export { expect } from '@playwright/test'
