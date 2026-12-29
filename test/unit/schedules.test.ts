import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from '../../server/database/schema.ts'
import { loadRoute, stubNitroGlobals, type FakeEvent } from './support/nitro.ts'
import { useAuthEnv } from './support/env.ts'

const password = 'correct-horse-1'
let auth: typeof import('../../server/utils/auth.ts').auth
let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>
let today: string

beforeAll(async () => {
  useAuthEnv()
  stubNitroGlobals()
  ;({ auth } = await import('../../server/utils/auth.ts'))
  db = (await import('../../server/utils/db.ts')).useDb()
  today = (await import('../../shared/utils/schedule-rules.ts')).salonToday()
  vi.unstubAllEnvs()
})

let counter = 0
async function createAccount(role: 'admin' | 'user', { profile = true, active = true, permissions = [] as ('schedules' | 'services')[] } = {}) {
  const email = `staff${++counter}@skeddy.test`
  const { user } = await auth.api.createUser({ body: { email, password, role, name: 'Anna', data: { last_name: `Nowak${counter}` } } })
  if (profile) {
    db.insert(schema.employee).values({ user_id: user.id, job_title: 'Barber', active }).run()
  }
  if (permissions.length) {
    db.insert(schema.user_permission).values(permissions.map(permission => ({ user_id: user.id, permission }))).run()
  }
  const { headers } = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true })
  return { id: user.id, headers: new Headers({ cookie: headers.getSetCookie().map(value => value.split(';')[0]).join('; ') }) }
}

async function call<T = unknown>(route: string, event: FakeEvent) {
  return await (await loadRoute(route))(event) as T
}

function dateInDays(days: number) {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

const closed = null
const week = [{ start_time: '10:00', end_time: '18:00' }, closed, closed, closed, closed, { start_time: '09:00', end_time: '21:00' }, closed]

const scheduleRoutes: [string, Partial<FakeEvent>][] = [
  ['panel/schedules/index.get.ts', {}],
  ['panel/schedules/[id]/index.get.ts', { params: { id: 'x' } }],
  ['panel/schedules/[id]/work-hours.put.ts', { params: { id: 'x' }, body: week }],
  ['panel/schedules/[id]/overrides/index.post.ts', { params: { id: 'x' }, body: {} }],
  ['panel/schedules/[id]/overrides/[date].put.ts', { params: { id: 'x', date: '2030-01-01' }, body: {} }],
  ['panel/schedules/[id]/overrides/[date].delete.ts', { params: { id: 'x', date: '2030-01-01' } }]
]
const openingHoursRoute: [string, Partial<FakeEvent>] = ['panel/settings/opening-hours.put.ts', { body: week }]
const visitBreakRoutes: [string, Partial<FakeEvent>][] = [
  ['panel/settings/visit-break.get.ts', {}],
  ['panel/settings/visit-break.put.ts', { body: { visit_break_minutes: 15 } }]
]

describe('schedule API access', () => {
  it.each([...scheduleRoutes, openingHoursRoute, ...visitBreakRoutes, ['panel/my-schedule.get.ts', {}] as const])('%s answers 401 without a session', async (route, extra) => {
    await expect(call(route, { headers: new Headers(), ...extra })).rejects.toMatchObject({ statusCode: 401 })
  })

  it.each(scheduleRoutes)('%s answers 403 for staff without the schedules permission', async (route, extra) => {
    const { headers } = await createAccount('user', { permissions: ['services'] })
    await expect(call(route, { headers, ...extra })).rejects.toMatchObject({ statusCode: 403, message: 'Access denied' })
  })

  it.each(scheduleRoutes)('%s lets staff with the schedules permission through to the employee lookup', async (route, extra) => {
    const { headers } = await createAccount('user', { profile: false, permissions: ['schedules'] })
    const result = call(route, { headers, ...extra })
    await (route === 'panel/schedules/index.get.ts' ? expect(result).resolves.toBeInstanceOf(Array) : expect(result).rejects.toMatchObject({ statusCode: 404 }))
  })

  it.each([openingHoursRoute, ...visitBreakRoutes])('%s lets only the admin through', async (route, extra) => {
    const { headers } = await createAccount('user', { permissions: ['schedules'] })
    await expect(call(route, { headers, ...extra })).rejects.toMatchObject({ statusCode: 403 })
  })

  it.each([
    ['without an employee profile', { profile: false }],
    ['with an inactive profile', { active: false }]
  ])('refuses My schedule to staff %s', async (_, options) => {
    const { headers } = await createAccount('admin', options)
    await expect(call('panel/my-schedule.get.ts', { headers })).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('opening hours', () => {
  it('replaces the week and serves it publicly', async () => {
    const { headers } = await createAccount('admin')
    const saved = [{ weekday: 0, start_time: '10:00', end_time: '18:00' }, { weekday: 5, start_time: '09:00', end_time: '21:00' }]
    await expect(call('panel/settings/opening-hours.put.ts', { headers, body: week })).resolves.toEqual(saved)
    await expect(call('opening-hours.get.ts', { headers: new Headers() })).resolves.toEqual(saved)

    await expect(call('panel/settings/opening-hours.put.ts', { headers, body: Array(7).fill(null) })).resolves.toEqual([])
  })

  it('refuses an invalid week and keeps the saved one', async () => {
    const { headers } = await createAccount('admin')
    await call('panel/settings/opening-hours.put.ts', { headers, body: week })
    const invalid = [...week.slice(0, 6), { start_time: '18:00', end_time: '10:00' }]
    await expect(call('panel/settings/opening-hours.put.ts', { headers, body: invalid }))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ weekday: 6, code: 'order' }] } })
    await expect(call('opening-hours.get.ts', { headers: new Headers() })).resolves.toHaveLength(2)
  })
})

describe('visit break', () => {
  it('is 10 minutes until the admin changes it, and keeps the saved one after an invalid value', async () => {
    const { headers } = await createAccount('admin')
    const read = () => call('panel/settings/visit-break.get.ts', { headers })
    await expect(read()).resolves.toEqual({ visit_break_minutes: 10 })
    for (const visit_break_minutes of [20, 0]) {
      await expect(call('panel/settings/visit-break.put.ts', { headers, body: { visit_break_minutes } })).resolves.toEqual({ visit_break_minutes })
    }
    for (const body of [{ visit_break_minutes: 7 }, null]) {
      await expect(call('panel/settings/visit-break.put.ts', { headers, body })).rejects.toMatchObject({ statusCode: 400 })
    }
    await expect(read()).resolves.toEqual({ visit_break_minutes: 0 })
  })
})

describe('employee schedules', () => {
  async function setUp() {
    const editor = await createAccount('user', { permissions: ['schedules'] })
    const employee = await createAccount('user', { active: false })
    return { headers: editor.headers, id: employee.id }
  }

  it('lists inactive employees too', async () => {
    const { headers, id } = await setUp()
    const list = await call<{ id: string, active: boolean }[]>('panel/schedules/index.get.ts', { headers })
    expect(list.find(entry => entry.id === id)).toMatchObject({ active: false, name: 'Anna' })
  })

  it('replaces the weekly hours and shows only overrides from today on', async () => {
    const { headers, id } = await setUp()
    db.insert(schema.schedule_override).values([
      { employee_id: id, date: dateInDays(-1), start_time: null, end_time: null },
      { employee_id: id, date: today, start_time: '12:00', end_time: '14:00' }
    ]).run()

    const schedule = await call('panel/schedules/[id]/work-hours.put.ts', { headers, params: { id }, body: week })
    expect(schedule).toMatchObject({
      employee: { id },
      work_hours: [{ weekday: 0, start_time: '10:00', end_time: '18:00' }, { weekday: 5, start_time: '09:00', end_time: '21:00' }],
      schedule_overrides: [{ date: today, start_time: '12:00', end_time: '14:00' }]
    })
    await expect(call('panel/schedules/[id]/index.get.ts', { headers, params: { id } })).resolves.toEqual(schedule)

    await expect(call('panel/schedules/[id]/work-hours.put.ts', { headers, params: { id }, body: Array(7).fill(null) }))
      .resolves.toMatchObject({ work_hours: [] })
  })

  it('refuses an invalid week', async () => {
    const { headers, id } = await setUp()
    await expect(call('panel/schedules/[id]/work-hours.put.ts', { headers, params: { id }, body: week.slice(1) }))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ weekday: null, code: 'invalid' }] } })
  })

  it('adds, moves and deletes an override', async () => {
    const { headers, id } = await setUp()
    const first = dateInDays(3)
    const moved = dateInDays(5)
    const added = await call('panel/schedules/[id]/overrides/index.post.ts', { headers, params: { id }, body: { date: first, start_time: null, end_time: null } })
    expect(added).toMatchObject({ schedule_overrides: [{ date: first, start_time: null, end_time: null }] })

    const edited = await call('panel/schedules/[id]/overrides/[date].put.ts', { headers, params: { id, date: first }, body: { date: moved, start_time: '10:00', end_time: '14:00' } })
    expect(edited).toMatchObject({ schedule_overrides: [{ date: moved, start_time: '10:00', end_time: '14:00' }] })

    const deleted = await call('panel/schedules/[id]/overrides/[date].delete.ts', { headers, params: { id, date: moved } })
    expect(deleted).toMatchObject({ schedule_overrides: [] })
  })

  it('refuses a second override on the same date, a past date and a missing override', async () => {
    const { headers, id } = await setUp()
    const date = dateInDays(2)
    const other = dateInDays(4)
    for (const target of [date, other]) {
      await call('panel/schedules/[id]/overrides/index.post.ts', { headers, params: { id }, body: { date: target } })
    }
    await expect(call('panel/schedules/[id]/overrides/index.post.ts', { headers, params: { id }, body: { date } }))
      .rejects.toMatchObject({ statusCode: 409, data: { field: 'date' } })
    await expect(call('panel/schedules/[id]/overrides/[date].put.ts', { headers, params: { id, date: other }, body: { date } }))
      .rejects.toMatchObject({ statusCode: 409 })
    await expect(call('panel/schedules/[id]/overrides/index.post.ts', { headers, params: { id }, body: { date: dateInDays(-1) } }))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ field: 'date', code: 'past' }] } })
    await expect(call('panel/schedules/[id]/overrides/[date].put.ts', { headers, params: { id, date: dateInDays(9) }, body: { date: dateInDays(9) } }))
      .rejects.toMatchObject({ statusCode: 404, message: 'No such override' })
    // Overrides before today are history: they can be neither moved nor deleted.
    db.insert(schema.schedule_override).values({ employee_id: id, date: dateInDays(-2), start_time: null, end_time: null }).run()
    await expect(call('panel/schedules/[id]/overrides/[date].put.ts', { headers, params: { id, date: dateInDays(-2) }, body: { date: dateInDays(6) } }))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ field: 'date', code: 'past' }] } })
    await expect(call('panel/schedules/[id]/overrides/[date].delete.ts', { headers, params: { id, date: dateInDays(-2) } }))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ field: 'date', code: 'past' }] } })
    expect(db.select().from(schema.schedule_override).all().filter(row => row.employee_id === id).map(row => row.date)).toContain(dateInDays(-2))
    // Saving an override on its own date only changes its hours.
    await expect(call('panel/schedules/[id]/overrides/[date].put.ts', { headers, params: { id, date }, body: { date, start_time: '10:00', end_time: '12:00' } }))
      .resolves.toMatchObject({ schedule_overrides: [{ date, start_time: '10:00' }, { date: other }] })
  })

  it('shows an active employee their own schedule', async () => {
    const { id, headers } = await createAccount('user')
    db.insert(schema.work_hours).values({ employee_id: id, weekday: 2, start_time: '11:00', end_time: '19:00' }).run()
    await expect(call('panel/my-schedule.get.ts', { headers })).resolves.toMatchObject({
      employee: { id },
      work_hours: [{ weekday: 2, start_time: '11:00', end_time: '19:00' }],
      schedule_overrides: []
    })
  })
})
