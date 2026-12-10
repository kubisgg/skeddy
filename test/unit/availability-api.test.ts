import { beforeAll, describe, expect, it } from 'vitest'
import * as schema from '../../server/database/schema.ts'
import { importServer, loadRoute, stubNitroGlobals } from './support/nitro.ts'
import { useTempDatabase } from './support/env.ts'

interface Day { date: string, slots: string[] }
interface AvailabilityModule {
  readAvailability: (query: Record<string, unknown>, now?: Date) => { service: { id: number, name: string, duration_minutes: number }, employee: { id: string, name: string, last_name: string }, days: Day[] }
}

let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>
let readAvailability: AvailabilityModule['readAvailability']
let ids: { haircut: number, coloring: number, retired: number }

// 10:00 on Monday 7 January 2030 in Warsaw.
const now = new Date('2030-01-07T09:00:00Z')

function employee(id: string, { active = true, categories = [] as number[] } = {}) {
  db.insert(schema.user).values({ id, name: 'Ola', last_name: id, email: `${id}@skeddy.test` }).run()
  db.insert(schema.employee).values({ user_id: id, job_title: 'Barber', active }).run()
  if (categories.length) {
    db.insert(schema.employee_category).values(categories.map(category_id => ({ employee_id: id, category_id }))).run()
  }
}

beforeAll(async () => {
  useTempDatabase()
  stubNitroGlobals()
  db = (await import('../../server/utils/db.ts')).useDb()
  ;({ readAvailability } = await importServer<AvailabilityModule>('utils/availability.ts'))

  const hair = db.insert(schema.category).values({ name: 'Hair' }).returning().get().id
  const color = db.insert(schema.category).values({ name: 'Coloring' }).returning().get().id
  const service = (name: string, category_id: number, active = true) =>
    db.insert(schema.service).values({ name, category_id, price: 80, duration_minutes: 45, active }).returning().get().id
  ids = { haircut: service('Haircut', hair), coloring: service('Coloring', color), retired: service('Retired', hair, false) }

  // Monday to Friday 10–20, Saturday 9–16.
  db.insert(schema.opening_hours).values([
    ...[0, 1, 2, 3, 4].map(weekday => ({ weekday, start_time: '10:00', end_time: '20:00' })),
    { weekday: 5, start_time: '09:00', end_time: '16:00' }
  ]).run()

  employee('ola', { categories: [hair] })
  db.insert(schema.work_hours).values([
    { employee_id: 'ola', weekday: 0, start_time: '10:00', end_time: '12:00' },
    // Starts before the salon opens, so only the part from 10:00 counts.
    { employee_id: 'ola', weekday: 1, start_time: '08:00', end_time: '11:00' }
  ]).run()
  db.insert(schema.schedule_override).values([
    { employee_id: 'ola', date: '2030-01-14', start_time: null, end_time: null },
    // An override from before today is history and must not matter.
    { employee_id: 'ola', date: '2030-01-06', start_time: '10:00', end_time: '12:00' }
  ]).run()
  employee('away', { active: false, categories: [hair] })
  employee('idle', { categories: [hair] })
})

describe('readAvailability', () => {
  it('gives 28 days from today with the starts that fit, at least 30 minutes from now on the first day', () => {
    const result = readAvailability({ service_id: String(ids.haircut), employee_id: 'ola' }, now)
    expect(result.service).toEqual({ id: ids.haircut, name: 'Haircut', duration_minutes: 45 })
    expect(result.employee).toEqual({ id: 'ola', name: 'Ola', last_name: 'ola' })
    expect(result.days).toHaveLength(28)
    expect(result.days[0]).toEqual({ date: '2030-01-07', slots: ['10:30', '10:45', '11:00', '11:15'] })
    expect(result.days[1]).toEqual({ date: '2030-01-08', slots: ['10:00', '10:15'] })
    expect(result.days[2]).toEqual({ date: '2030-01-09', slots: [] })
    expect(result.days.at(-1)!.date).toBe('2030-02-03')
  })

  it('applies a day-off override to its date only', () => {
    const days = readAvailability({ service_id: String(ids.haircut), employee_id: 'ola' }, now).days
    expect(days.find(day => day.date === '2030-01-14')!.slots).toEqual([])
    expect(days.find(day => day.date === '2030-01-21')!.slots).toHaveLength(6)
  })

  it('offers nothing to an employee without hours, instead of failing', () => {
    const days = readAvailability({ service_id: String(ids.haircut), employee_id: 'idle' }, now).days
    expect(days.every(day => !day.slots.length)).toBe(true)
  })

  it.each([
    ['no service', {}, 400, 'service_id must be a service id'],
    ['a malformed service id', { service_id: '0x1', employee_id: 'ola' }, 400, 'service_id must be a service id'],
    ['a service id past the safe integers', { service_id: '9007199254740993', employee_id: 'ola' }, 400, 'service_id must be a service id'],
    ['no employee', { service_id: '1' }, 400, 'employee_id must be an employee id'],
    ['an unknown service', { service_id: '999999', employee_id: 'ola' }, 404, 'No such service'],
    ['an unknown employee', { service_id: 'HAIRCUT', employee_id: 'nobody' }, 404, 'No such employee'],
    ['an inactive employee', { service_id: 'HAIRCUT', employee_id: 'away' }, 404, 'No such employee']
  ])('refuses %s', (_, query: Record<string, string>, statusCode, message) => {
    const resolved = { ...query, ...query.service_id === 'HAIRCUT' ? { service_id: String(ids.haircut) } : {} }
    expect(() => readAvailability(resolved, now)).toThrow(expect.objectContaining({ statusCode, message }))
  })

  it('refuses an inactive service and a service outside the employee categories', () => {
    expect(() => readAvailability({ service_id: String(ids.retired), employee_id: 'ola' }, now))
      .toThrow(expect.objectContaining({ statusCode: 404, message: 'No such service' }))
    expect(() => readAvailability({ service_id: String(ids.coloring), employee_id: 'ola' }, now))
      .toThrow(expect.objectContaining({ statusCode: 404, message: 'The employee does not perform this service' }))
  })
})

describe('GET /api/availability', () => {
  it('reads the service and employee from the query', async () => {
    const handler = await loadRoute('availability.get.ts')
    const result = await handler({ headers: new Headers(), query: { service_id: String(ids.haircut), employee_id: 'ola' } }) as { days: Day[] }
    expect(result.days).toHaveLength(28)
  })
})
