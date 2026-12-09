import { beforeAll, describe, expect, it } from 'vitest'
import { loadHandler, stubNitroGlobals } from './support/nitro.ts'

let check: Awaited<ReturnType<typeof loadHandler>>

beforeAll(async () => {
  stubNitroGlobals()
  check = await loadHandler('middleware/panel-same-origin.ts')
})

// The handler is synchronous; async turns its result or throw into a promise for the assertions.
async function request(method: string, path: string, headers: Record<string, string>) {
  return await check({ method, path, headers: new Headers({ host: 'salon.example:3000', ...headers }) })
}

describe('panel same-origin check', () => {
  it.each([
    ['the panel itself (Sec-Fetch-Site)', { 'sec-fetch-site': 'same-origin', 'origin': 'http://salon.example:3000' }],
    ['a browser that sends only Origin', { origin: 'http://salon.example:3000' }],
    ['a client that is not a browser', {}]
  ])('lets a write from %s through', async (_, headers) => {
    await expect(request('POST', '/api/panel/employees', headers)).resolves.toBeUndefined()
  })

  it.each([
    // Another port on the same host is the same site, so the Lax cookie is sent; Sec-Fetch-Site says same-site.
    ['another port on the same host', { 'sec-fetch-site': 'same-site', 'origin': 'http://salon.example:8080' }],
    ['another site', { 'sec-fetch-site': 'cross-site', 'origin': 'https://evil.example' }],
    ['an older browser on another port', { origin: 'http://salon.example:8080' }],
    ['a malformed origin', { origin: 'null' }]
  ])('refuses a write from %s', async (_, headers) => {
    for (const [method, path] of [['POST', '/api/panel/password'], ['PATCH', '/api/panel/employees/e1'], ['POST', '/api/panel/employees/e1/reset-password']]) {
      await expect(request(method!, path!, headers)).rejects.toMatchObject({ statusCode: 403, message: 'Cross-site request refused' })
    }
  })

  it('ignores reads and paths outside the panel API', async () => {
    const foreign = { 'sec-fetch-site': 'cross-site', 'origin': 'https://evil.example' }
    await expect(request('GET', '/api/panel/employees', foreign)).resolves.toBeUndefined()
    await expect(request('POST', '/api/auth/sign-in/email', foreign)).resolves.toBeUndefined()
  })
})
