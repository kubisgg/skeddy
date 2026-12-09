import { afterEach, describe, expect, it, vi } from 'vitest'
import { socketIpHeader } from '../../server/utils/auth-ip.ts'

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
  async function loadRoute(request: Request, peerIp: string | undefined) {
    const response = new Response('ok')
    const handler = vi.fn().mockResolvedValue(response)
    const toWebRequest = vi.fn().mockReturnValue(request)
    const getRequestIP = vi.fn().mockReturnValue(peerIp)
    vi.stubGlobal('defineEventHandler', (fn: unknown) => fn)
    vi.stubGlobal('toWebRequest', toWebRequest)
    vi.stubGlobal('getRequestIP', getRequestIP)
    vi.stubGlobal('auth', { handler })

    const { default: route } = await import(routePath) as { default: (event: unknown) => Promise<Response> }
    return { route, response, handler, toWebRequest, getRequestIP }
  }

  it('overwrites the internal socket IP header with the TCP peer address', async () => {
    const request = new Request('http://localhost:3000/api/auth/get-session', {
      headers: { [socketIpHeader]: '198.51.100.1' }
    })
    const event = { path: '/api/auth/get-session' }
    const { route, response, handler, toWebRequest, getRequestIP } = await loadRoute(request, '203.0.113.10')

    await expect(route(event)).resolves.toBe(response)
    expect(toWebRequest).toHaveBeenCalledWith(event)
    expect(getRequestIP).toHaveBeenCalledWith(event)
    expect(handler).toHaveBeenCalledWith(request)
    expect(request.headers.get(socketIpHeader)).toBe('203.0.113.10')
  })

  it('strips a client-supplied socket IP header when the peer address is unavailable', async () => {
    const request = new Request('http://localhost:3000/api/auth/get-session', {
      headers: { [socketIpHeader]: '198.51.100.1' }
    })
    const event = { path: '/api/auth/get-session' }
    const { route, handler } = await loadRoute(request, undefined)

    await route(event)
    expect(handler).toHaveBeenCalledWith(request)
    expect(request.headers.get(socketIpHeader)).toBeNull()
  })
})
