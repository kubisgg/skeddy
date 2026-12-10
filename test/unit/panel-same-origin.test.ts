import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadHandler, stubNitroGlobals } from './support/nitro.ts'

let check: Awaited<ReturnType<typeof loadHandler>>

beforeAll(async () => {
  stubNitroGlobals()
  check = await loadHandler('middleware/panel-same-origin.ts')
})

beforeEach(() => {
  // Without it the request Host decides, as in development.
  vi.stubEnv('BETTER_AUTH_URL', undefined)
  vi.stubEnv('BETTER_AUTH_TRUSTED_ORIGINS', undefined)
  vi.stubEnv('NODE_ENV', 'development')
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

  describe('with BETTER_AUTH_URL set', () => {
    // A reverse proxy rewrote Host to the upstream address; only the configured URL is reliable.
    function proxied(origin: string) {
      return check({ method: 'POST', path: '/api/panel/password', headers: new Headers({ host: '127.0.0.1:3000', origin }) })
    }

    it('accepts the configured origin over plain HTTP, whatever Host says', async () => {
      vi.stubEnv('BETTER_AUTH_URL', 'http://salon.example')
      await expect((async () => proxied('http://salon.example'))()).resolves.toBeUndefined()
    })

    it('also accepts origins listed in BETTER_AUTH_TRUSTED_ORIGINS, which Better Auth trusts for sign-in', async () => {
      vi.stubEnv('BETTER_AUTH_URL', 'http://salon.example')
      vi.stubEnv('BETTER_AUTH_TRUSTED_ORIGINS', 'not a url, http://salon.tailnet.example:3000')
      await expect((async () => proxied('http://salon.tailnet.example:3000'))()).resolves.toBeUndefined()
      await expect((async () => proxied('http://other.tailnet.example:3000'))()).rejects.toMatchObject({ statusCode: 403 })
    })

    it('ignores trusted entries that are not http or https, whose origin is "null"', async () => {
      vi.stubEnv('BETTER_AUTH_URL', 'http://salon.example')
      vi.stubEnv('BETTER_AUTH_TRUSTED_ORIGINS', 'salon.example:3000, file:///srv/app')
      await expect((async () => proxied('file:///tmp/page.html'))()).rejects.toMatchObject({ statusCode: 403 })
      await expect((async () => proxied('salon.example:3000'))()).rejects.toMatchObject({ statusCode: 403 })
    })

    it.each(['https://salon.example', 'http://salon.example:8080', 'http://127.0.0.1:3000'])('refuses %s, which is not the configured origin', async (origin) => {
      vi.stubEnv('BETTER_AUTH_URL', 'http://salon.example')
      await expect((async () => proxied(origin))()).rejects.toMatchObject({ statusCode: 403 })
    })
  })

  it('ignores reads and paths outside the panel API', async () => {
    const foreign = { 'sec-fetch-site': 'cross-site', 'origin': 'https://evil.example' }
    await expect(request('GET', '/api/panel/employees', foreign)).resolves.toBeUndefined()
    await expect(request('POST', '/api/auth/sign-in/email', foreign)).resolves.toBeUndefined()
  })
})
