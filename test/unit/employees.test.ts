import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from '../../server/database/schema.ts'
import { importServer, loadRoute, stubNitroGlobals, type FakeEvent } from './support/nitro.ts'
import { testOrigin, useAuthEnv } from './support/env.ts'

// Written out instead of `typeof import(...)`, which would pull a file with Nitro globals into the node typecheck.
interface PanelAccessModule {
  requirePermission: (event: { headers: Headers }, permission: 'services' | 'bookings' | 'schedules') => Promise<{ id: string }>
}

const password = 'correct-horse-1'
let auth: typeof import('../../server/utils/auth.ts').auth
let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>
let employees: typeof import('../../server/utils/employees.ts')
let panelAccess: PanelAccessModule
let categoryIds: Record<'Hair' | 'Beard' | 'Coloring', number>

beforeAll(async () => {
  useAuthEnv()
  stubNitroGlobals()
  // Better Auth skips its origin check under NODE_ENV=test or TEST, and reads NODE_ENV once on import.
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('TEST', '')
  vi.stubEnv('TRUSTED_IP_HEADER', undefined)
  ;({ auth } = await import('../../server/utils/auth.ts'))
  db = (await import('../../server/utils/db.ts')).useDb()
  employees = await import('../../server/utils/employees.ts')
  panelAccess = await importServer<PanelAccessModule>('utils/panel-access.ts')
  vi.unstubAllEnvs()

  const insert = (name: string) => db.insert(schema.category).values({ name }).returning().get().id
  categoryIds = { Hair: insert('Hair'), Beard: insert('Beard'), Coloring: insert('Coloring') }
})

let counter = 0
function uniqueEmail(prefix = 'staff') {
  return `${prefix}${++counter}@skeddy.test`
}

async function createAccount(role: 'admin' | 'user', { email = uniqueEmail(role), profile = false } = {}) {
  const { user } = await auth.api.createUser({ body: { email, password, role, name: 'Anna', data: { last_name: 'Nowak' } } })
  if (profile) {
    db.insert(schema.employee).values({ user_id: user.id, job_title: 'Barber' }).run()
  }
  return user
}

async function signIn(email: string, pass = password) {
  const { headers } = await auth.api.signInEmail({ body: { email, password: pass }, returnHeaders: true })
  return new Headers({ cookie: headers.getSetCookie().map(value => value.split(';')[0]).join('; ') })
}

async function adminHeaders() {
  const admin = await createAccount('admin')
  return { admin, headers: await signIn(admin.email) }
}

function signInRequest(email: string, pass: string) {
  return auth.handler(new Request(`${testOrigin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'origin': testOrigin },
    body: JSON.stringify({ email, password: pass })
  }))
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Ola',
    last_name: 'Kowalska',
    email: uniqueEmail('new'),
    job_title: 'Barber',
    category_ids: [categoryIds.Hair],
    active: true,
    permissions: ['services'],
    ...overrides
  }
}

async function call<T = unknown>(route: string, event: FakeEvent) {
  return await (await loadRoute(route))(event) as T
}

async function createEmployee(headers: Headers, overrides: Record<string, unknown> = {}) {
  return await call('panel/employees/index.post.ts', { headers, body: input(overrides) }) as { employee: { id: string, email: string }, password: string }
}

function storedUser(id: string) {
  return db.$client.prepare('select role, banned, must_change_password from user where id = ?').get(id) as { role: string, banned: number, must_change_password: number }
}

function sessionCount(id: string) {
  return db.$client.prepare('select count(*) from session where user_id = ?').pluck().get(id)
}

const adminRoutes: [string, Partial<FakeEvent>][] = [
  ['panel/categories.get.ts', {}],
  ['panel/employees/index.get.ts', {}],
  ['panel/employees/index.post.ts', { body: {} }],
  ['panel/employees/[id].patch.ts', { body: {}, params: { id: 'x' } }],
  ['panel/employees/[id]/reset-password.post.ts', { params: { id: 'x' } }]
]

describe('panel API access', () => {
  it.each([...adminRoutes, ['panel/me.get.ts', {}] as const])('%s answers 401 without a session', async (route, extra) => {
    await expect(call(route, { headers: new Headers(), ...extra })).rejects.toMatchObject({ statusCode: 401 })
  })

  it.each(adminRoutes)('%s answers 403 for staff without the admin role', async (route, extra) => {
    const user = await createAccount('user', { profile: true })
    await expect(call(route, { headers: await signIn(user.email), ...extra })).rejects.toMatchObject({ statusCode: 403, message: 'Access denied' })
  })

  it('answers 403 until a forced password change is done', async () => {
    const { headers } = await adminHeaders()
    const { employee, password: generated } = await createEmployee(headers)
    await expect(call('panel/me.get.ts', { headers: await signIn(employee.email, generated) }))
      .rejects.toMatchObject({ statusCode: 403, message: 'Change the password first' })
  })
})

describe('GET /api/panel/me', () => {
  it('gives the admin every permission', async () => {
    const { headers } = await adminHeaders()
    await expect(call('panel/me.get.ts', { headers })).resolves.toEqual({ isAdmin: true, isEmployee: false, permissions: ['services', 'bookings', 'schedules'] })
  })

  it('gives other staff only what was granted, and isEmployee only with an active profile', async () => {
    const user = await createAccount('user', { profile: true })
    db.insert(schema.user_permission).values([{ user_id: user.id, permission: 'bookings' }, { user_id: user.id, permission: 'retired' }]).run()
    const headers = await signIn(user.email)
    await expect(call('panel/me.get.ts', { headers })).resolves.toEqual({ isAdmin: false, isEmployee: true, permissions: ['bookings'] })

    db.$client.prepare('update employee set active = 0 where user_id = ?').run(user.id)
    await expect(call('panel/me.get.ts', { headers })).resolves.toMatchObject({ isEmployee: false })
  })
})

describe('requirePermission', () => {
  it('lets the admin and staff with the permission through, and refuses the rest', async () => {
    const { admin, headers } = await adminHeaders()
    await expect(panelAccess.requirePermission({ headers }, 'services')).resolves.toMatchObject({ id: admin.id })

    const user = await createAccount('user')
    db.insert(schema.user_permission).values({ user_id: user.id, permission: 'services' }).run()
    const userHeaders = await signIn(user.email)
    await expect(panelAccess.requirePermission({ headers: userHeaders }, 'services')).resolves.toMatchObject({ id: user.id })
    await expect(panelAccess.requirePermission({ headers: userHeaders }, 'schedules')).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('POST /api/panel/employees', () => {
  it('creates an account that must change its generated password', async () => {
    const { headers } = await adminHeaders()
    const event: FakeEvent = { headers, body: input({ email: ' New.Person@Skeddy.TEST ', name: ' Ola ', category_ids: [categoryIds.Hair, categoryIds.Beard, categoryIds.Hair] }) }
    const result = await call<{ employee: { id: string }, password: string }>('panel/employees/index.post.ts', event)

    expect(event.status).toBe(201)
    expect(result.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
    expect(result.employee).toMatchObject({
      name: 'Ola',
      email: 'new.person@skeddy.test',
      active: true,
      is_admin: false,
      categories: [{ name: 'Beard' }, { name: 'Hair' }],
      permissions: ['services']
    })
    expect(storedUser(result.employee.id)).toEqual({ role: 'user', banned: 0, must_change_password: 1 })

    const session = await auth.api.getSession({ headers: await signIn('new.person@skeddy.test', result.password) })
    expect(session?.user.must_change_password).toBe(true)
  })

  it('bans an employee created as inactive', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers, { active: false })
    expect(storedUser(employee.id).banned).toBe(1)
  })

  it('rejects invalid fields with the shared rules', async () => {
    const { headers } = await adminHeaders()
    await expect(call('panel/employees/index.post.ts', { headers, body: input({ name: ' ', email: 'bad@', permissions: ['root'] }) })).rejects.toMatchObject({
      statusCode: 400,
      message: 'Invalid fields: name (required), email (invalid), permissions (invalid)',
      data: { issues: [{ field: 'name', code: 'required' }, { field: 'email', code: 'invalid' }, { field: 'permissions', code: 'invalid' }] }
    })
  })

  it('rejects an unknown category', async () => {
    const { headers } = await adminHeaders()
    await expect(createEmployee(headers, { category_ids: [9999] })).rejects.toMatchObject({ statusCode: 400, message: 'Unknown category' })
  })

  it('answers 409 for an email that already has an account, in any letter case', async () => {
    const { admin, headers } = await adminHeaders()
    await expect(createEmployee(headers, { email: admin.email.toUpperCase() })).rejects.toMatchObject({ statusCode: 409 })
    expect(db.$client.prepare('select count(*) from user where email = ?').pluck().get(admin.email)).toBe(1)
  })
})

describe('GET /api/panel/employees', () => {
  it('lists inactive employees too', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers, { active: false })
    const list = await call('panel/employees/index.get.ts', { headers }) as { id: string, active: boolean }[]
    expect(list.find(entry => entry.id === employee.id)).toMatchObject({ active: false })
  })

  it('lists categories by name', async () => {
    const { headers } = await adminHeaders()
    await expect(call('panel/categories.get.ts', { headers })).resolves.toEqual([
      { id: categoryIds.Beard, name: 'Beard' },
      { id: categoryIds.Coloring, name: 'Coloring' },
      { id: categoryIds.Hair, name: 'Hair' }
    ])
  })
})

describe('PATCH /api/panel/employees/[id]', () => {
  function patch(headers: Headers, id: string, body: unknown) {
    return call('panel/employees/[id].patch.ts', { headers, params: { id }, body })
  }

  it('updates the account, profile, categories and permissions', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers)
    const updated = await patch(headers, employee.id, input({ name: 'Ewa', email: employee.email, job_title: 'Colorist', category_ids: [categoryIds.Coloring], permissions: ['bookings', 'schedules'] }))
    expect(updated).toMatchObject({ name: 'Ewa', job_title: 'Colorist', categories: [{ name: 'Coloring' }], permissions: ['bookings', 'schedules'] })
  })

  it('can remove every category and permission', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers)
    const updated = await patch(headers, employee.id, input({ email: employee.email, category_ids: [], permissions: [] }))
    expect(updated).toMatchObject({ categories: [], permissions: [] })
  })

  it('answers 404 for an unknown employee and 409 for an email of another account', async () => {
    const { admin, headers } = await adminHeaders()
    await expect(patch(headers, 'missing', input())).rejects.toMatchObject({ statusCode: 404 })
    const { employee } = await createEmployee(headers)
    await expect(patch(headers, employee.id, input({ email: admin.email }))).rejects.toMatchObject({ statusCode: 409 })
  })

  it('bans a deactivated employee, which ends their sessions, and lifts the ban on reactivation', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers)
    const accountHeaders = await signIn(employee.email, (await call<{ password: string }>('panel/employees/[id]/reset-password.post.ts', { headers, params: { id: employee.id } })).password)
    expect(sessionCount(employee.id)).toBe(1)

    await patch(headers, employee.id, input({ email: employee.email, active: false }))
    expect(storedUser(employee.id).banned).toBe(1)
    expect(sessionCount(employee.id)).toBe(0)
    expect(await auth.api.getSession({ headers: accountHeaders })).toBeNull()
    expect(employees.findActiveEmployee(employee.id)).toBeUndefined()

    await patch(headers, employee.id, input({ email: employee.email, active: true }))
    expect(storedUser(employee.id).banned).toBe(0)
    expect(employees.findActiveEmployee(employee.id)).toMatchObject({ id: employee.id })
  })

  it('only takes a deactivated admin off the booking list and stores no permissions for them', async () => {
    const { admin, headers } = await adminHeaders()
    db.insert(schema.employee).values({ user_id: admin.id, job_title: 'Owner' }).run()
    const updated = await patch(headers, admin.id, input({ email: admin.email, active: false, permissions: ['services'] }))

    expect(updated).toMatchObject({ active: false, is_admin: true, permissions: [] })
    expect(storedUser(admin.id).banned).toBe(0)
    await expect(call('panel/me.get.ts', { headers })).resolves.toMatchObject({ isAdmin: true, isEmployee: false })
  })
})

describe('POST /api/panel/employees/[id]/reset-password', () => {
  function reset(headers: Headers, id: string) {
    return call('panel/employees/[id]/reset-password.post.ts', { headers, params: { id } }) as Promise<{ password: string }>
  }

  it('replaces the password, ends every session and forces a new change', async () => {
    const { headers } = await adminHeaders()
    const { employee, password: first } = await createEmployee(headers)
    await call('panel/password.post.ts', { headers: await signIn(employee.email, first), body: { new_password: 'own-password-1' } })
    const oldSession = await signIn(employee.email, 'own-password-1')
    expect(storedUser(employee.id).must_change_password).toBe(0)

    const { password: second } = await reset(headers, employee.id)
    expect(second).not.toBe(first)
    expect(storedUser(employee.id).must_change_password).toBe(1)
    expect(await auth.api.getSession({ headers: oldSession })).toBeNull()
    expect((await signInRequest(employee.email, 'own-password-1')).status).toBe(401)
    expect((await signInRequest(employee.email, second)).status).toBe(200)
  })

  it('refuses unknown employees and the signed-in owner', async () => {
    const { admin, headers } = await adminHeaders()
    await expect(reset(headers, 'missing')).rejects.toMatchObject({ statusCode: 404 })
    db.insert(schema.employee).values({ user_id: admin.id, job_title: 'Owner' }).run()
    await expect(reset(headers, admin.id)).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('change-password', () => {
  async function newEmployee() {
    const { headers } = await adminHeaders()
    const { employee, password: generated } = await createEmployee(headers)
    return { employee, generated, headers: await signIn(employee.email, generated) }
  }

  // It would clear nothing and keep the other sessions opened with the temporary password.
  it('is refused while the employee still has to set their own password', async () => {
    const { employee, generated, headers } = await newEmployee()
    await expect(auth.api.changePassword({ body: { currentPassword: generated, newPassword: 'own-password-1' }, headers }))
      .rejects.toMatchObject({ statusCode: 403, body: { message: 'Set the new password in the panel first' } })
    expect(storedUser(employee.id).must_change_password).toBe(1)
    expect((await signInRequest(employee.email, generated)).status).toBe(200)
  })

  it('works once the required change is done', async () => {
    const { employee, generated, headers } = await newEmployee()
    await call('panel/password.post.ts', { headers, body: { new_password: 'own-password-1' } })
    await auth.api.changePassword({ body: { currentPassword: 'own-password-1', newPassword: 'own-password-2' }, headers })
    expect((await signInRequest(employee.email, 'own-password-2')).status).toBe(200)
    expect((await signInRequest(employee.email, generated)).status).toBe(401)
  })
})

describe('POST /api/panel/password', () => {
  async function newEmployee() {
    const { headers } = await adminHeaders()
    const { employee, password: generated } = await createEmployee(headers)
    return { employee, generated, headers: await signIn(employee.email, generated) }
  }

  function setPassword(headers: Headers, body: unknown) {
    const event: FakeEvent = { headers, body }
    return call('panel/password.post.ts', event).then(() => event)
  }

  it('sets the first own password without the temporary one, keeps this session and ends the others', async () => {
    const { employee, generated, headers } = await newEmployee()
    const otherSession = await signIn(employee.email, generated)

    const event = await setPassword(headers, { new_password: 'own-password-1' })
    expect(event.status).toBe(204)
    expect(storedUser(employee.id).must_change_password).toBe(0)
    expect(await auth.api.getSession({ headers })).toMatchObject({ user: { id: employee.id } })
    expect(await auth.api.getSession({ headers: otherSession })).toBeNull()
    expect((await signInRequest(employee.email, generated)).status).toBe(401)
    expect((await signInRequest(employee.email, 'own-password-1')).status).toBe(200)
  })

  it('works only while the change is required', async () => {
    const { headers } = await newEmployee()
    await setPassword(headers, { new_password: 'own-password-1' })
    await expect(setPassword(headers, { new_password: 'own-password-2' }))
      .rejects.toMatchObject({ statusCode: 403, message: 'No password change is required' })
    await expect(setPassword(new Headers(), { new_password: 'own-password-2' })).rejects.toMatchObject({ statusCode: 401 })
  })

  // Both requests pass the first check before either finishes hashing; only the first may write.
  it('lets only one of two overlapping requests set the password', async () => {
    const { employee, generated, headers } = await newEmployee()
    const otherSession = await signIn(employee.email, generated)

    const attempts = [
      { headers, password: 'own-password-1' },
      { headers: otherSession, password: 'own-password-2' }
    ]
    const results = await Promise.allSettled(attempts.map(attempt => setPassword(attempt.headers, { new_password: attempt.password })))
    // Either may finish hashing first.
    const winner = results.findIndex(result => result.status === 'fulfilled')
    const loser = 1 - winner
    expect(winner).not.toBe(-1)
    expect(results[loser]).toMatchObject({ status: 'rejected', reason: { statusCode: 409 } })
    expect((await signInRequest(employee.email, attempts[winner]!.password)).status).toBe(200)
    expect((await signInRequest(employee.email, attempts[loser]!.password)).status).toBe(401)
    expect(await auth.api.getSession({ headers: attempts[winner]!.headers })).toMatchObject({ user: { id: employee.id } })
  })

  it('does not accept the temporary password again', async () => {
    const { employee, generated, headers } = await newEmployee()
    await expect(setPassword(headers, { new_password: generated }))
      .rejects.toMatchObject({ statusCode: 400, data: { code: 'SAME_PASSWORD' } })
    expect(storedUser(employee.id).must_change_password).toBe(1)
  })

  it.each([
    ['a short password', { new_password: 'short' }, 'Password must have at least 8 characters.'],
    ['no password', {}, 'Password must be a string.'],
    ['no body', null, 'Password must be a string.']
  ])('rejects %s', async (_, body, message) => {
    const { employee, headers } = await newEmployee()
    await expect(setPassword(headers, body)).rejects.toMatchObject({ statusCode: 400, message })
    expect(storedUser(employee.id).must_change_password).toBe(1)
  })
})

describe('sign-in of a deactivated account', () => {
  async function bannedEmployee() {
    const { headers } = await adminHeaders()
    const { employee, password: generated } = await createEmployee(headers, { active: false })
    return { email: employee.email, generated }
  }

  async function answer(response: Response) {
    return { status: response.status, body: await response.json() }
  }

  // Better Auth checks the ban only when it creates a session, after the password matched. If that ever
  // changes, a wrong password would tell an attacker that the email has an account.
  it('gives a wrong password exactly the answer of an unknown email', async () => {
    const { email } = await bannedEmployee()
    const inactive = await answer(await signInRequest(email, 'wrong-password'))
    const unknown = await answer(await signInRequest(uniqueEmail('nobody'), 'wrong-password'))
    expect(inactive).toEqual(unknown)
    expect(inactive).toEqual({ status: 401, body: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' } })
  })

  it('says the account is inactive only after the correct password', async () => {
    const { email, generated } = await bannedEmployee()
    expect(await answer(await signInRequest(email, generated))).toEqual({
      status: 403,
      body: { code: 'BANNED_USER', message: 'This account is inactive. Contact the salon owner.' }
    })
  })
})

describe('public employees', () => {
  it('lists only active employees with categories, weekly hours and overrides from today', async () => {
    const { headers } = await adminHeaders()
    const { employee: active } = await createEmployee(headers, { name: 'Aaron', category_ids: [categoryIds.Hair, categoryIds.Beard] })
    const { employee: inactive } = await createEmployee(headers, { active: false })
    db.insert(schema.work_hours).values([
      { employee_id: active.id, weekday: 4, start_time: '12:00', end_time: '20:00' },
      { employee_id: active.id, weekday: 0, start_time: '10:00', end_time: '18:00' }
    ]).run()
    db.insert(schema.schedule_override).values([
      { employee_id: active.id, date: '2026-12-01', start_time: null, end_time: null },
      { employee_id: active.id, date: '2026-12-03', start_time: '10:00', end_time: '14:00' },
      { employee_id: active.id, date: '2026-12-02', start_time: null, end_time: null }
    ]).run()

    vi.useFakeTimers({ toFake: ['Date'] })
    // 23:30 UTC on 1 December is already 2 December in Warsaw.
    vi.setSystemTime(new Date('2026-12-01T23:30:00Z'))
    const list = await call('employees.get.ts', { headers: new Headers() }) as { id: string }[]
    vi.useRealTimers()

    expect(list.map(entry => entry.id)).not.toContain(inactive.id)
    expect(list.find(entry => entry.id === active.id)).toEqual({
      id: active.id,
      name: 'Aaron',
      last_name: 'Kowalska',
      job_title: 'Barber',
      rating_average: 0,
      rating_count: 0,
      categories: ['Beard', 'Hair'],
      work_hours: [{ weekday: 0, start_time: '10:00', end_time: '18:00' }, { weekday: 4, start_time: '12:00', end_time: '20:00' }],
      schedule_overrides: [{ date: '2026-12-02', start_time: null, end_time: null }, { date: '2026-12-03', start_time: '10:00', end_time: '14:00' }]
    })
  })

  it('finds only active employees for bookings', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers, { active: false })
    expect(employees.findActiveEmployee(employee.id)).toBeUndefined()
    expect(employees.findActiveEmployee('missing')).toBeUndefined()
  })

  it('rejects times that end before they start', async () => {
    const { headers } = await adminHeaders()
    const { employee } = await createEmployee(headers)
    const user = { user_id: employee.id }
    expect(() => db.insert(schema.work_hours).values({ employee_id: user.user_id, weekday: 6, start_time: '18:00', end_time: '10:00' }).run()).toThrow(/CHECK constraint failed/)
    expect(() => db.insert(schema.work_hours).values({ employee_id: user.user_id, weekday: 7, start_time: '10:00', end_time: '18:00' }).run()).toThrow(/CHECK constraint failed/)
    expect(() => db.insert(schema.schedule_override).values({ employee_id: user.user_id, date: '2030-01-01', start_time: '10:00', end_time: null }).run()).toThrow(/CHECK constraint failed/)
  })
})
