import { and, between, eq } from 'drizzle-orm'
import { booking, employee_category, schedule_override, service, work_hours } from '../database/schema.ts'
import { addDays, availabilityDays, availableHours, bookingCutoff, earliestStart, freeSlots, isOnSalonClock, toMinutes } from '../../shared/utils/availability.ts'
import { salonToday } from '../../shared/utils/schedule-rules.ts'
import { useDb } from './db.ts'
import { findActiveEmployee } from './employees.ts'
import { readSalonSettings } from './salon-settings.ts'
import { listOpeningHours } from './schedules.ts'
import { parseServiceId } from './services.ts'

function notFound(message: string) {
  return createError({ statusCode: 404, statusMessage: 'Not Found', message })
}

function badRequest(message: string) {
  return createError({ statusCode: 400, statusMessage: 'Bad Request', message })
}

function findBookableService(id: number) {
  const found = useDb().select()
    .from(service).where(and(eq(service.id, id), eq(service.active, true))).get()
  if (!found) {
    throw notFound('No such service')
  }
  return found
}

function findBookableEmployee(id: string, categoryId: number) {
  const found = findActiveEmployee(id)
  if (!found) {
    throw notFound('No such employee')
  }
  const performs = useDb().select().from(employee_category)
    .where(and(eq(employee_category.employee_id, id), eq(employee_category.category_id, categoryId))).get()
  if (!performs) {
    throw notFound('The employee does not perform this service')
  }
  return found
}

export function loadAvailability(serviceId: number, employeeId: string, now = new Date()) {
  const bookable = findBookableService(serviceId)
  const staff = findBookableEmployee(employeeId, bookable.category_id)

  const db = useDb()
  const today = salonToday(now)
  const last = addDays(today, availabilityDays - 1)
  const schedule = {
    work_hours: db.select({ weekday: work_hours.weekday, start_time: work_hours.start_time, end_time: work_hours.end_time })
      .from(work_hours).where(eq(work_hours.employee_id, staff.id)).all(),
    schedule_overrides: db.select({ date: schedule_override.date, start_time: schedule_override.start_time, end_time: schedule_override.end_time })
      .from(schedule_override)
      .where(and(eq(schedule_override.employee_id, staff.id), between(schedule_override.date, today, last))).all()
  }
  const openingHours = listOpeningHours()
  // From yesterday, because the break after a late visit can reach past midnight.
  const visits = db.select({ date: booking.date, start_time: booking.start_time, end_time: booking.end_time })
    .from(booking)
    .where(and(eq(booking.employee_id, staff.id), between(booking.date, addDays(today, -1), last))).all()
  const visitsByDate = Map.groupBy(visits, visit => visit.date)
  const { visit_break_minutes } = readSalonSettings()
  const cutoff = bookingCutoff(now)

  /** The visits on `date` and the days next to it, in minutes since midnight of `date`. */
  function busyAround(date: string) {
    return [-1, 0, 1].flatMap(days => (visitsByDate.get(addDays(date, days)) ?? []).map(visit => ({
      from: days * 24 * 60 + toMinutes(visit.start_time),
      to: days * 24 * 60 + toMinutes(visit.end_time)
    })))
  }

  function slotsOn(date: string) {
    if (date < today || date > last) {
      return []
    }
    const hours = availableHours(date, schedule, openingHours)
    return freeSlots(hours, bookable.duration_minutes, visit_break_minutes, busyAround(date), earliestStart(date, cutoff))
      .filter(time => isOnSalonClock(date, time))
  }

  return { bookable, staff, today, slotsOn }
}

/**
 * Free start times for the service with the employee, day by day from today in the salon.
 * The query comes straight from the client: `service_id` and `employee_id` are checked here.
 */
export function readAvailability(query: { service_id?: unknown, employee_id?: unknown }, now = new Date()) {
  const { service_id, employee_id } = query
  const serviceId = parseServiceId(service_id)
  if (serviceId === undefined) {
    throw badRequest('service_id must be a service id')
  }
  if (typeof employee_id !== 'string' || !employee_id) {
    throw badRequest('employee_id must be an employee id')
  }
  const { bookable, staff, today, slotsOn } = loadAvailability(serviceId, employee_id, now)
  const days = Array.from({ length: availabilityDays }, (_, offset) => {
    const date = addDays(today, offset)
    return { date, slots: slotsOn(date) }
  })

  return {
    service: { id: bookable.id, name: bookable.name, duration_minutes: bookable.duration_minutes },
    employee: staff,
    days
  }
}

export type Availability = ReturnType<typeof readAvailability>
