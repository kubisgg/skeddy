import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import type { Permission } from '~~/shared/utils/permissions'
import adminMiddleware from '~/middleware/admin'
import employeeMiddleware from '~/middleware/employee'
import guestMiddleware from '~/middleware/guest'
import schedulesMiddleware from '~/middleware/schedules'
import panelMiddleware from '~/middleware/panel.global'
import servicesMiddleware from '~/middleware/services'

const { getSession, navigateTo, fetchMe } = vi.hoisted(() => ({
  getSession: vi.fn(),
  navigateTo: vi.fn((to: string) => `redirect:${to}`),
  fetchMe: vi.fn()
}))

mockNuxtImport('authClient', () => ({ getSession }))
mockNuxtImport('navigateTo', () => navigateTo)
registerEndpoint('/api/panel/me', () => fetchMe())

function to(path: string) {
  return { path } as RouteLocationNormalized
}

function session(user: { must_change_password?: boolean } = {}) {
  return { data: { user: { role: 'user', must_change_password: false, ...user } }, error: null }
}

const access = { isAdmin: false, isEmployee: true, permissions: [] as Permission[] }

beforeEach(() => {
  getSession.mockReset()
  navigateTo.mockClear()
  fetchMe.mockReset().mockReturnValue(access)
  usePanelAccess().value = null
})

describe('panel middleware', () => {
  it.each(['/', '/login', '/panelists'])('leaves %s alone', async (path) => {
    await expect(panelMiddleware(to(path), to(path))).resolves.toBeUndefined()
    expect(getSession).not.toHaveBeenCalled()
  })

  it('loads the panel access for a signed-in staff member', async () => {
    getSession.mockResolvedValue(session())
    await expect(panelMiddleware(to('/panel'), to('/'))).resolves.toBeUndefined()
    expect(fetchMe).toHaveBeenCalledOnce()
    expect(usePanelAccess().value).toEqual(access)
  })

  it('sends a signed-out visitor to /login', async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    await expect(panelMiddleware(to('/panel/employees'), to('/'))).resolves.toBe('redirect:/login')
  })

  it.each(['/panel', '/panel/employees', '/Panel/Employees'])('keeps an account that must change its password on the password page instead of %s', async (path) => {
    getSession.mockResolvedValue(session({ must_change_password: true }))
    await expect(panelMiddleware(to(path), to('/'))).resolves.toBe('redirect:/panel/password-required')
    expect(fetchMe).not.toHaveBeenCalled()
  })

  it('shows the password page to an account that must change its password', async () => {
    getSession.mockResolvedValue(session({ must_change_password: true }))
    await expect(panelMiddleware(to('/panel/password-required'), to('/'))).resolves.toBeUndefined()
  })

  it.each(['/panel/password-required', '/panel/password-required/'])('sends everyone else from %s to /panel', async (path) => {
    getSession.mockResolvedValue(session())
    await expect(panelMiddleware(to(path), to('/'))).resolves.toBe('redirect:/panel')
  })

  it.each([
    ['the session request fails', () => getSession.mockResolvedValue({ data: null, error: { status: 500 } }), 'Could not check the session'],
    ['the network is down', () => getSession.mockRejectedValue(new TypeError('Failed to fetch')), 'Could not check the session'],
    ['the access cannot be loaded', () => {
      getSession.mockResolvedValue(session())
      fetchMe.mockImplementation(() => {
        throw createError({ statusCode: 500 })
      })
    }, 'Could not load the panel access']
  ])('shows a fatal 503 when %s', async (_, arrange, message) => {
    arrange()
    await expect(panelMiddleware(to('/panel'), to('/'))).rejects.toMatchObject({ statusCode: 503, message, fatal: true })
  })
})

describe.each([
  ['admin', adminMiddleware, { ...access, isAdmin: true }, { ...access, isAdmin: false }],
  ['employee', employeeMiddleware, { ...access, isEmployee: true }, { ...access, isAdmin: true, isEmployee: false }],
  ['services', servicesMiddleware, { ...access, permissions: ['services'] as Permission[] }, { ...access, permissions: ['bookings', 'schedules'] as Permission[] }],
  ['schedules', schedulesMiddleware, { ...access, permissions: ['schedules'] as Permission[] }, { ...access, permissions: ['services', 'bookings'] as Permission[] }]
])('%s middleware', (_, middleware, allowed, denied) => {
  it('lets matching staff through', () => {
    usePanelAccess().value = allowed
    expect(middleware(to('/panel/x'), to('/'))).toBeUndefined()
  })

  it.each([['other staff', denied], ['unknown access', null]])('shows a fatal 403 for %s', (_, value) => {
    usePanelAccess().value = value
    let thrown: unknown
    try {
      middleware(to('/panel/x'), to('/'))
    } catch (error) {
      thrown = error
    }
    expect(thrown).toMatchObject({ statusCode: 403, message: 'Access denied', fatal: true })
  })
})

describe('guest middleware', () => {
  it('sends any signed-in account to the panel', async () => {
    getSession.mockResolvedValue(session())
    await expect(guestMiddleware(to('/login'), to('/'))).resolves.toBe('redirect:/panel')
  })

  it.each([
    ['a signed-out visitor', () => getSession.mockResolvedValue({ data: null, error: null })],
    ['a failed session request', () => getSession.mockResolvedValue({ data: null, error: { status: 500 } })],
    ['a network failure', () => getSession.mockRejectedValue(new TypeError('Failed to fetch'))]
  ])('shows the login page to %s', async (_, arrange) => {
    arrange()
    await expect(guestMiddleware(to('/login'), to('/'))).resolves.toBeUndefined()
    expect(navigateTo).not.toHaveBeenCalled()
  })
})
