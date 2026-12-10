import { and, asc, eq, gte } from 'drizzle-orm'
import { employee, opening_hours, schedule_override, user, work_hours } from '../database/schema.ts'
import { parseOverrideInput, parseWeekInput, salonToday, type DateHours, type WeekdayHours } from '../../shared/utils/schedule-rules.ts'
import { useDb } from './db.ts'

function badRequest(issues: unknown[]) {
  return createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Invalid schedule', data: { issues } })
}

function readWeek(body: unknown) {
  const result = parseWeekInput(body)
  if (result.issues) {
    throw badRequest(result.issues)
  }
  return result.data
}

export function listOpeningHours(): WeekdayHours[] {
  return useDb().select().from(opening_hours).orderBy(asc(opening_hours.weekday)).all()
}

/** Replaces the whole week; the body is seven entries, Monday first, null for a closed day. */
export function replaceOpeningHours(body: unknown) {
  const week = readWeek(body)
  useDb().transaction((tx) => {
    tx.delete(opening_hours).run()
    if (week.length) {
      tx.insert(opening_hours).values(week).run()
    }
  })
  return listOpeningHours()
}

/** Every employee, inactive ones too, so their schedule can be ready before they come back. */
export function listScheduleEmployees() {
  return useDb().select({ id: employee.user_id, name: user.name, last_name: user.last_name, active: employee.active })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.user_id))
    .orderBy(asc(user.name), asc(user.last_name))
    .all()
}

function findEmployee(id: string) {
  const found = listScheduleEmployees().find(entry => entry.id === id)
  if (!found) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'No such employee' })
  }
  return found
}

/** The weekly hours and the overrides from today on; throws 404 for an unknown employee. */
export function readSchedule(id: string, now = new Date()) {
  const db = useDb()
  const found = findEmployee(id)
  const weekly: WeekdayHours[] = db.select({ weekday: work_hours.weekday, start_time: work_hours.start_time, end_time: work_hours.end_time })
    .from(work_hours).where(eq(work_hours.employee_id, id)).orderBy(asc(work_hours.weekday)).all()
  const overrides: DateHours[] = db.select({ date: schedule_override.date, start_time: schedule_override.start_time, end_time: schedule_override.end_time })
    .from(schedule_override)
    .where(and(eq(schedule_override.employee_id, id), gte(schedule_override.date, salonToday(now))))
    .orderBy(asc(schedule_override.date))
    .all()
  return { employee: found, work_hours: weekly, schedule_overrides: overrides }
}

export type EmployeeSchedule = ReturnType<typeof readSchedule>

export function replaceWorkHours(id: string, body: unknown) {
  findEmployee(id)
  const week = readWeek(body)
  useDb().transaction((tx) => {
    tx.delete(work_hours).where(eq(work_hours.employee_id, id)).run()
    if (week.length) {
      tx.insert(work_hours).values(week.map(day => ({ employee_id: id, ...day }))).run()
    }
  })
  return readSchedule(id)
}

// Overrides before today are history: the panel no longer lists them, so they cannot be changed either.
function assertNotPast(date: string, now: Date) {
  if (date < salonToday(now)) {
    throw badRequest([{ field: 'date', code: 'past' }])
  }
}

function overrideAt(id: string, date: string) {
  return and(eq(schedule_override.employee_id, id), eq(schedule_override.date, date))
}

/**
 * Saves an override. `previousDate` is the date of the override being edited, which moves to the new date;
 * without it the override is new. Either way another override already on the new date is a 409.
 */
export function saveOverride(id: string, body: unknown, previousDate?: string, now = new Date()) {
  findEmployee(id)
  if (previousDate) {
    assertNotPast(previousDate, now)
  }
  const result = parseOverrideInput(body, salonToday(now))
  if (result.issues) {
    throw badRequest(result.issues)
  }
  const override = result.data
  const db = useDb()
  // better-sqlite3 runs the transaction synchronously, so no other request can take the date between the check and the write.
  db.transaction((tx) => {
    if (previousDate && !tx.select().from(schedule_override).where(overrideAt(id, previousDate)).get()) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'No such override' })
    }
    if (override.date !== previousDate && tx.select().from(schedule_override).where(overrideAt(id, override.date)).get()) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'The date already has an override', data: { field: 'date' } })
    }
    if (previousDate) {
      tx.delete(schedule_override).where(overrideAt(id, previousDate)).run()
    }
    tx.insert(schedule_override).values({ employee_id: id, ...override }).run()
  })
  return readSchedule(id, now)
}

export function deleteOverride(id: string, date: string, now = new Date()) {
  findEmployee(id)
  assertNotPast(date, now)
  useDb().delete(schedule_override).where(overrideAt(id, date)).run()
  return readSchedule(id, now)
}
