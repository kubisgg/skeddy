import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveAuthUrl } from '../../server/utils/auth-url.ts'
import { testSecret, useTempDatabase } from './support/env.ts'

afterEach(() => {
  vi.resetModules()
})

describe('resolveAuthUrl', () => {
  it.each([undefined, '', '   \n'])('throws in production for %j', (value) => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('BETTER_AUTH_URL', value)
    expect(() => resolveAuthUrl()).toThrow('BETTER_AUTH_URL is not set. Set it to the app origin (http:// or https://) in production.')
  })

  it.each([undefined, '', '   \n'])('returns undefined outside production for %j', (value) => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('BETTER_AUTH_URL', value)
    expect(resolveAuthUrl()).toBeUndefined()
  })

  it.each(['http://100.64.0.1:3000', 'https://skeddy.example.com'])('returns the trimmed URL for %s', (url) => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('BETTER_AUTH_URL', `  ${url}  `)
    expect(resolveAuthUrl()).toBe(url)
  })

  it.each(['skeddy.example.com', 'ftp://skeddy.example.com', 'not a url'])('rejects invalid URL %j', (value) => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('BETTER_AUTH_URL', value)
    expect(() => resolveAuthUrl()).toThrow('BETTER_AUTH_URL must be a valid http:// or https:// URL.')
  })
})

describe('auth production cookie configuration', () => {
  async function loadProductionAuth(baseUrl: string | undefined) {
    useTempDatabase()
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TEST', '')
    vi.stubEnv('BETTER_AUTH_SECRET', testSecret)
    vi.stubEnv('BETTER_AUTH_URL', baseUrl)
    vi.resetModules()
    return await import('../../server/utils/auth.ts')
  }

  it('refuses to start in production without BETTER_AUTH_URL', async () => {
    await expect(loadProductionAuth(undefined)).rejects.toThrow('BETTER_AUTH_URL is not set.')
  })

  it('issues non-secure session cookies when BETTER_AUTH_URL uses http', async () => {
    const { auth } = await loadProductionAuth('http://100.64.0.1:3000')
    await auth.api.createUser({
      body: { email: 'admin@skeddy.test', password: 'correct-horse-1', role: 'admin', name: 'Anna', data: { last_name: 'Nowak' } }
    })
    const response = await auth.handler(new Request('http://100.64.0.1:3000/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'http://100.64.0.1:3000' },
      body: JSON.stringify({ email: 'admin@skeddy.test', password: 'correct-horse-1' })
    }))
    expect(response.status).toBe(200)
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toMatch(/^better-auth\.session_token=/)
    expect(setCookie).not.toContain('__Secure-')
    expect(setCookie).not.toMatch(/;\s*Secure\b/i)
  })

  it('keeps __Secure- and Secure cookies when BETTER_AUTH_URL uses https', async () => {
    const { auth } = await loadProductionAuth('https://skeddy.example.com')
    await auth.api.createUser({
      body: { email: 'admin@skeddy.test', password: 'correct-horse-1', role: 'admin', name: 'Anna', data: { last_name: 'Nowak' } }
    })
    const response = await auth.handler(new Request('https://skeddy.example.com/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'https://skeddy.example.com' },
      body: JSON.stringify({ email: 'admin@skeddy.test', password: 'correct-horse-1' })
    }))
    expect(response.status).toBe(200)
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toMatch(/^__Secure-better-auth\.session_token=/)
    expect(setCookie).toMatch(/;\s*Secure\b/i)
  })
})
