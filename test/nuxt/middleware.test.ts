import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import adminMiddleware from '~/middleware/admin'
import guestMiddleware from '~/middleware/guest'

const { getSession, navigateTo } = vi.hoisted(() => ({
  getSession: vi.fn(),
  navigateTo: vi.fn((to: string) => `redirect:${to}`)
}))

mockNuxtImport('authClient', () => ({ getSession }))
mockNuxtImport('navigateTo', () => navigateTo)

const route = { path: '/panel' } as RouteLocationNormalized

function session(role: string | null) {
  return { data: { user: { role } }, error: null }
}

beforeEach(() => {
  getSession.mockReset()
  navigateTo.mockClear()
})

describe('admin middleware', () => {
  it('lets an admin through', async () => {
    getSession.mockResolvedValue(session('admin'))
    await expect(adminMiddleware(route, route)).resolves.toBeUndefined()
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('lets an account with several roles including admin through', async () => {
    getSession.mockResolvedValue(session('user,admin'))
    await expect(adminMiddleware(route, route)).resolves.toBeUndefined()
  })

  it('sends a signed-out visitor to /login', async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    await expect(adminMiddleware(route, route)).resolves.toBe('redirect:/login')
  })

  it.each([['user'], [null]])('shows a fatal 403 for the %j role', async (role) => {
    getSession.mockResolvedValue(session(role))
    await expect(adminMiddleware(route, route)).rejects.toMatchObject({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied', fatal: true })
  })

  it('shows a fatal 503 when the session request fails', async () => {
    getSession.mockResolvedValue({ data: null, error: { status: 500 } })
    await expect(adminMiddleware(route, route)).rejects.toMatchObject({ statusCode: 503, message: 'Could not check the session', fatal: true })
  })

  it('shows a fatal 503 when the network is down', async () => {
    getSession.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(adminMiddleware(route, route)).rejects.toMatchObject({ statusCode: 503, fatal: true })
  })
})

describe('guest middleware', () => {
  it('sends a signed-in admin to the panel', async () => {
    getSession.mockResolvedValue(session('user,admin'))
    await expect(guestMiddleware(route, route)).resolves.toBe('redirect:/panel')
  })

  it.each([
    ['a non-admin account', () => getSession.mockResolvedValue(session('user'))],
    ['a signed-out visitor', () => getSession.mockResolvedValue({ data: null, error: null })],
    ['a failed session request', () => getSession.mockResolvedValue({ data: null, error: { status: 500 } })],
    ['a network failure', () => getSession.mockRejectedValue(new TypeError('Failed to fetch'))]
  ])('shows the login page to %s', async (_, arrange) => {
    arrange()
    await expect(guestMiddleware(route, route)).resolves.toBeUndefined()
    expect(navigateTo).not.toHaveBeenCalled()
  })
})
