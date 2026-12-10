import { and, asc, eq, gte } from 'drizzle-orm'
import { employee_category, schedule_override, service, work_hours } from '../database/schema.ts'
import { addDays, availabilityDays, availableHours, bookingCutoff, earliestStart, freeSlots } from '../../shared/utils/availability.ts'
import { salonToday, type TimeRange } from '../../shared/utils/schedule-rules.ts'
import { useDb } from './db.ts'
import { findActiveEmployee } from './employees.ts'
import { listOpeningHours } from './schedules.ts'
import { parseServiceId } from './services.ts'

function notFound(message: string) {
  return createError({ statusCode: 404, statusMessage: 'Not Found', message })
}

function badRequest(message: string) {
  return createError({ statusCode: 400, statusMessage: 'Bad Request', message })
}

function findBookableService(id: number) {
  const found = useDb().select({ id: service.id, name: service.name, category_id: service.category_id, duration_minutes: service.duration_minutes })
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
  const bookable = findBookableService(serviceId)
  const staff = findBookableEmployee(employee_id, bookable.category_id)

  const db = useDb()
  const today = salonToday(now)
  const schedule = {
    work_hours: db.select({ weekday: work_hours.weekday, start_time: work_hours.start_time, end_time: work_hours.end_time })
      .from(work_hours).where(eq(work_hours.employee_id, staff.id)).all(),
    schedule_overrides: db.select({ date: schedule_override.date, start_time: schedule_override.start_time, end_time: schedule_override.end_time })
      .from(schedule_override)
      .where(and(eq(schedule_override.employee_id, staff.id), gte(schedule_override.date, today)))
      .orderBy(asc(schedule_override.date)).all()
  }
  const openingHours = listOpeningHours()
  // There are no bookings yet (#7); once there are, the employee's visits on each date go here.
  const busy: TimeRange[] = []
  const cutoff = bookingCutoff(now)

  const days = Array.from({ length: availabilityDays }, (_, offset) => {
    const date = addDays(today, offset)
    const hours = availableHours(date, schedule, openingHours)
    return { date, slots: freeSlots(hours, bookable.duration_minutes, busy, earliestStart(date, cutoff)) }
  })

  return {
    service: { id: bookable.id, name: bookable.name, duration_minutes: bookable.duration_minutes },
    employee: staff,
    days
  }
}

export type Availability = ReturnType<typeof readAvailability>
