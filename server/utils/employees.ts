import { and, asc, eq, gte, inArray } from 'drizzle-orm'
import { category, employee, employee_category, schedule_override, user, user_permission, work_hours } from '../database/schema.ts'
import { isAdmin } from '../../shared/utils/account-rules.ts'
import { isPermission } from '../../shared/utils/permissions.ts'
import { useDb } from './db.ts'

const salonDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' })

/** Today's date in the salon as `YYYY-MM-DD`. */
export function salonToday(now = new Date()) {
  return salonDateFormatter.format(now)
}

function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const groups = new Map<K, T[]>()
  for (const row of rows) {
    groups.set(key(row), [...groups.get(key(row)) ?? [], row])
  }
  return groups
}

function categoriesByEmployee(ids: string[]) {
  const rows = useDb().select({ employee_id: employee_category.employee_id, id: category.id, name: category.name })
    .from(employee_category)
    .innerJoin(category, eq(category.id, employee_category.category_id))
    .where(inArray(employee_category.employee_id, ids))
    .orderBy(asc(category.name))
    .all()
  return groupBy(rows, row => row.employee_id)
}

/** Active employees for the public salon page, with the schedule from today on. */
export function listPublicEmployees(now = new Date()) {
  const db = useDb()
  const rows = db.select({
    id: employee.user_id,
    name: user.name,
    last_name: user.last_name,
    job_title: employee.job_title,
    rating_average: employee.rating_average,
    rating_count: employee.rating_count
  })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.user_id))
    .where(eq(employee.active, true))
    .orderBy(asc(user.name), asc(user.last_name))
    .all()
  const ids = rows.map(row => row.id)
  const categories = categoriesByEmployee(ids)
  const hours = groupBy(
    db.select().from(work_hours).where(inArray(work_hours.employee_id, ids)).orderBy(asc(work_hours.weekday)).all(),
    row => row.employee_id
  )
  const overrides = groupBy(
    db.select().from(schedule_override)
      .where(and(inArray(schedule_override.employee_id, ids), gte(schedule_override.date, salonToday(now))))
      .orderBy(asc(schedule_override.date))
      .all(),
    row => row.employee_id
  )
  return rows.map(row => ({
    ...row,
    categories: (categories.get(row.id) ?? []).map(entry => entry.name),
    work_hours: (hours.get(row.id) ?? []).map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time })),
    schedule_overrides: (overrides.get(row.id) ?? []).map(({ date, start_time, end_time }) => ({ date, start_time, end_time }))
  }))
}

export type PublicEmployee = ReturnType<typeof listPublicEmployees>[number]

/** The employee behind `id` if they can take bookings; inactive or unknown ids give undefined. */
export function findActiveEmployee(id: string) {
  return useDb().select({ id: employee.user_id, name: user.name, last_name: user.last_name })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.user_id))
    .where(and(eq(employee.user_id, id), eq(employee.active, true)))
    .get()
}

/** Every employee, inactive ones included, for the owner's panel. */
export function listPanelEmployees() {
  const db = useDb()
  const rows = db.select({
    id: employee.user_id,
    name: user.name,
    last_name: user.last_name,
    email: user.email,
    role: user.role,
    job_title: employee.job_title,
    active: employee.active
  })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.user_id))
    .orderBy(asc(user.name), asc(user.last_name))
    .all()
  const ids = rows.map(row => row.id)
  const categories = categoriesByEmployee(ids)
  const granted = groupBy(db.select().from(user_permission).where(inArray(user_permission.user_id, ids)).all(), row => row.user_id)
  return rows.map(({ role, ...row }) => ({
    ...row,
    is_admin: isAdmin(role),
    categories: (categories.get(row.id) ?? []).map(({ id, name }) => ({ id, name })),
    permissions: (granted.get(row.id) ?? []).map(entry => entry.permission).filter(isPermission)
  }))
}

export type PanelEmployee = ReturnType<typeof listPanelEmployees>[number]

export function findPanelEmployee(id: string) {
  return listPanelEmployees().find(entry => entry.id === id)
}

export function listCategories() {
  return useDb().select().from(category).orderBy(asc(category.name)).all()
}
