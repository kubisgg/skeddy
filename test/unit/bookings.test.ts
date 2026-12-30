import { eq } from 'drizzle-orm'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from '../../server/database/schema.ts'
import { newAttemptId, type BookingConfirmation } from '../../shared/utils/booking-rules.ts'
import { useTempDatabase } from './support/env.ts'
import { importServer, loadRoute, stubNitroGlobals, type FakeEvent } from './support/nitro.ts'

let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>
let sendBooking: (body: unknown, now: Date) => BookingConfirmation

// Monday at 10:00 in Warsaw.
const now = new Date('2030-01-07T09:00:00Z')
const visit = {
  service_id: 1,
  employee_id: 'ola',
  date: '2030-01-07',
  start_time: '11:00',
  price: 80,
  duration_minutes: 45,
  attempt_id: '0123456789abcdef0123456789abcdef',
  client_name: ' Anna ',
  client_last_name: ' Nowak ',
  client_phone: '600 700 800',
  client_email: 'Anna@Example.com'
}
/** Books as a new client each time. */
function createBooking(body: object, at: Date) {
  return sendBooking({ ...body, attempt_id: newAttemptId() }, at)
}
const trim = { service_id: 2, duration_minutes: 30 }
const haircut = { id: 1, name: 'Haircut', category_id: 1, duration_minutes: 45, price: 80 }

beforeAll(async () => {
  useTempDatabase()
  stubNitroGlobals()
  db = (await import('../../server/utils/db.ts')).useDb()
  ;({ createBooking: sendBooking } = await importServer<{ createBooking: typeof sendBooking }>('utils/bookings.ts'))

  db.insert(schema.category).values([{ id: 1, name: 'Hair' }, { id: 2, name: 'Coloring' }]).run()
  db.insert(schema.service).values([
    haircut,
    { ...haircut, id: 2, name: 'Trim', duration_minutes: 30 },
    { ...haircut, id: 3, name: 'Retired', active: false },
    { ...haircut, id: 4, name: 'Coloring', category_id: 2 }
  ]).run()
  const week = [0, 1, 2, 3, 4, 5, 6]
  db.insert(schema.opening_hours).values(week.map(weekday => ({ weekday, start_time: '09:00', end_time: '14:00' }))).run()
  for (const id of ['ola', 'ewa', 'away']) {
    db.insert(schema.user).values({ id, name: id === 'ola' ? 'Ola' : 'Ewa', last_name: 'Lis', email: `${id}@skeddy.test` }).run()
    db.insert(schema.employee).values({ user_id: id, job_title: 'Barber', active: id !== 'away' }).run()
    db.insert(schema.employee_category).values({ employee_id: id, category_id: 1 }).run()
    db.insert(schema.work_hours).values(week.map(weekday => ({ employee_id: id, weekday, start_time: '08:00', end_time: '13:00' }))).run()
  }
  db.insert(schema.schedule_override).values([
    { employee_id: 'ola', date: '2030-01-08', start_time: '08:00', end_time: '16:00' },
    { employee_id: 'ola', date: '2030-01-09', start_time: null, end_time: null }
  ]).run()
})

afterEach(() => {
  vi.useRealTimers()
  db.delete(schema.booking).run()
  db.delete(schema.salon_settings).run()
})

describe('POST /api/bookings', () => {
  it('stores the normalized contact and service terms and returns only the confirmation with 201', async () => {
    vi.useFakeTimers({ now, toFake: ['Date'] })
    const post = await loadRoute('bookings.post.ts')
    const event: FakeEvent = { headers: new Headers(), body: { ...visit, end_time: '11:15' } }
    expect(await post(event)).toEqual({
      service: { name: 'Haircut', duration_minutes: 45 },
      employee: { name: 'Ola', last_name: 'Lis' },
      date: visit.date,
      start_time: '11:00',
      end_time: '11:45',
      price: 80
    })
    expect(event.status).toBe(201)
    const { duration_minutes: _, ...stored } = visit
    expect(db.select().from(schema.booking).all()).toEqual([{
      ...stored,
      id: expect.any(Number),
      client_name: 'Anna',
      client_last_name: 'Nowak',
      client_phone: '+48600700800',
      client_email: 'anna@example.com',
      end_time: '11:45',
      price: 80,
      created_at: expect.any(Date)
    }])
  })

  it('reports all invalid visit and contact fields together', async () => {
    const post = await loadRoute('bookings.post.ts')
    const body = { service_id: '1', employee_id: '', date: '2030-02-30', start_time: '24:00', client_last_name: 'x'.repeat(51), client_phone: '123', client_email: 'anna' }
    await expect(post({ headers: new Headers(), body })).rejects.toMatchObject({
      statusCode: 400,
      data: {
        issues: [
          { field: 'service_id', code: 'invalid' },
          { field: 'employee_id', code: 'invalid' },
          { field: 'date', code: 'invalid' },
          { field: 'start_time', code: 'invalid' },
          { field: 'price', code: 'invalid' },
          { field: 'duration_minutes', code: 'invalid' },
          { field: 'attempt_id', code: 'invalid' },
          { field: 'client_name', code: 'required' },
          { field: 'client_last_name', code: 'too_long' },
          { field: 'client_phone', code: 'invalid' },
          { field: 'client_email', code: 'invalid' }
        ]
      }
    })
    expect(db.select().from(schema.booking).all()).toEqual([])
  })

  it.each([
    ['unknown service', { service_id: 99 }, 'No such service'],
    ['inactive service', { service_id: 3 }, 'No such service'],
    ['unknown employee', { employee_id: 'unknown' }, 'No such employee'],
    ['inactive employee', { employee_id: 'away' }, 'No such employee'],
    ['unmatched category', { service_id: 4 }, 'The employee does not perform this service']
  ])('returns 404 for an %s', (_, fields, message) => {
    expect(() => createBooking({ ...visit, ...fields }, now)).toThrow(expect.objectContaining({ statusCode: 404, message }))
    expect(db.select().from(schema.booking).all()).toEqual([])
  })

  it.each([
    ['price', { price: 70 }],
    ['duration', { duration_minutes: 30 }]
  ])('returns 404 when the %s is no longer the one the client saw', (_, seen) => {
    expect(() => createBooking({ ...visit, ...seen }, now)).toThrow(expect.objectContaining({ statusCode: 404, message: 'The service has changed' }))
    expect(db.select().from(schema.booking).all()).toEqual([])
  })

  it.each([
    ['yesterday', '2030-01-06', '11:00'],
    ['earlier today', '2030-01-07', '09:45'],
    ['less than 30 minutes ahead', '2030-01-07', '10:15'],
    ['after the last bookable date', '2030-02-04', '11:00'],
    ['off the grid', '2030-01-07', '11:01'],
    ['ending after the shift', '2030-01-07', '12:30'],
    ['before opening', '2030-01-08', '08:45'],
    ['ending after closing', '2030-01-08', '13:30'],
    ['on a day off', '2030-01-09', '11:00']
  ])('returns 409 for a visit %s', (_, date, start_time) => {
    expect(() => createBooking({ ...visit, date, start_time }, now)).toThrow(expect.objectContaining({ statusCode: 409 }))
    expect(db.select().from(schema.booking).all()).toEqual([])
  })

  it.each([
    ['the same time', 1, '11:00'],
    ['another service ending during the visit', 2, '10:45'],
    ['another service starting during the visit', 2, '11:30'],
    ['a visit ending right before it, without a break', 2, '10:30'],
    ['a visit starting right after it, without a break', 2, '11:45']
  ])('returns 409 for %s', (_, service_id, start_time) => {
    createBooking(visit, now)
    expect(() => createBooking({ ...visit, ...(service_id === 2 && trim), start_time }, now)).toThrow(expect.objectContaining({ statusCode: 409 }))
    expect(db.select().from(schema.booking).all()).toHaveLength(1)
  })

  it('allows visits a break away from the booking and another employee at the same time', () => {
    // Not today, when the visit before it would be too soon to book.
    const later = { ...visit, date: '2030-01-10' }
    createBooking(later, now)
    expect(createBooking({ ...later, ...trim, start_time: '10:15' }, now).end_time).toBe('10:45')
    expect(createBooking({ ...later, ...trim, start_time: '12:00' }, now).end_time).toBe('12:30')
    expect(createBooking({ ...later, employee_id: 'ewa' }, now).employee.name).toBe('Ewa')
    expect(db.select().from(schema.booking).all()).toHaveLength(4)
  })

  it('returns the booked visit when the same attempt repeats it, with the latest contact details', ({ onTestFinished }) => {
    const first = sendBooking(visit, now)
    onTestFinished(() => {
      db.update(schema.service).set(haircut).where(eq(schema.service.id, haircut.id)).run()
    })
    // Neither a change of the service nor the time coming too close may turn the retry into a refusal.
    db.update(schema.service).set({ price: 100 }).where(eq(schema.service.id, haircut.id)).run()
    const later = new Date('2030-01-07T09:45:00Z')
    expect(sendBooking({ ...visit, client_phone: '500 600 700' }, later)).toEqual(first)
    expect(db.select().from(schema.booking).all()).toEqual([expect.objectContaining({ client_phone: '+48500600700', price: 80 })])
  })

  it('books another time with the same attempt as a separate visit', () => {
    sendBooking(visit, now)
    expect(sendBooking({ ...visit, date: '2030-01-10' }, now).date).toBe('2030-01-10')
    expect(db.select().from(schema.booking).all()).toHaveLength(2)
  })

  it('follows the break set by the admin', () => {
    db.insert(schema.salon_settings).values({ id: 1, visit_break_minutes: 0 }).run()
    createBooking(visit, now)
    expect(createBooking({ ...visit, ...trim, start_time: '11:45' }, now).start_time).toBe('11:45')

    db.update(schema.salon_settings).set({ visit_break_minutes: 20 }).run()
    expect(() => createBooking({ ...visit, ...trim, start_time: '12:30' }, now)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })

  it('keeps the original price and end time after the service changes', ({ onTestFinished }) => {
    createBooking(visit, now)
    onTestFinished(() => {
      db.update(schema.service).set(haircut).where(eq(schema.service.id, haircut.id)).run()
    })
    db.update(schema.service).set({ price: 100, duration_minutes: 15 }).where(eq(schema.service.id, haircut.id)).run()
    expect(db.select().from(schema.booking).get()).toMatchObject({ price: 80, end_time: '11:45' })
    expect(() => createBooking({ ...visit, price: 100, duration_minutes: 15, start_time: '11:30' }, now)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })
})

describe('GET /api/availability with bookings', () => {
  it('removes only overlapping slots for that employee and date, across services', async () => {
    vi.useFakeTimers({ now, toFake: ['Date'] })
    const get = await loadRoute('availability.get.ts')
    const event = { headers: new Headers(), query: { service_id: '2', employee_id: 'ola' } }
    const before = await get(event) as { days: { date: string, slots: string[] }[] }
    createBooking(visit, now)
    createBooking({ ...visit, date: '2030-02-03' }, now)
    createBooking({ ...visit, employee_id: 'ewa', start_time: '12:00' }, now)

    expect(await get(event)).toEqual({
      service: { id: 2, name: 'Trim', duration_minutes: 30 },
      employee: { id: 'ola', name: 'Ola', last_name: 'Lis' },
      days: before.days.map(({ date, slots }) => ({
        date,
        slots: date === visit.date || date === '2030-02-03' ? slots.filter(time => time <= '10:15' || time >= '12:00') : slots
      }))
    })
  })
})
