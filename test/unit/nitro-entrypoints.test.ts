import { afterEach, describe, expect, it, vi } from 'vitest'

// Nitro provides these as auto-imports; the tests supply them as globals. The paths are variables so the
// node typecheck, which has no Nitro globals, does not pull these files in.
const pluginPath = '../../server/plugins/auth.ts'
const routePath = '../../server/api/auth/[...all].ts'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('server/plugins/auth', () => {
  it('reads auth when the plugin runs, so a missing secret stops startup', async () => {
    const read = vi.fn()
    vi.stubGlobal('defineNitroPlugin', (plugin: () => void) => plugin)
    vi.stubGlobal('auth', undefined)
    Object.defineProperty(globalThis, 'auth', { get: read, configurable: true })

    const { default: plugin } = await import(pluginPath) as { default: () => void }
    expect(read).not.toHaveBeenCalled()
    plugin()
    expect(read).toHaveBeenCalledOnce()
  })
})

describe('server/api/auth/[...all]', () => {
  it('passes the request to the Better Auth handler', async () => {
    const request = new Request('http://localhost:3000/api/auth/get-session')
    const response = new Response('ok')
    const handler = vi.fn().mockResolvedValue(response)
    const event = { path: '/api/auth/get-session' }
    const toWebRequest = vi.fn().mockReturnValue(request)
    vi.stubGlobal('defineEventHandler', (fn: unknown) => fn)
    vi.stubGlobal('toWebRequest', toWebRequest)
    vi.stubGlobal('auth', { handler })

    const { default: route } = await import(routePath) as { default: (event: unknown) => Promise<Response> }
    await expect(route(event)).resolves.toBe(response)
    expect(toWebRequest).toHaveBeenCalledWith(event)
    expect(handler).toHaveBeenCalledWith(request)
  })
})
