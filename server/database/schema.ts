import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

// Columns follow the Better Auth core schema plus the fields added by its admin plugin.
const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  last_name: text('last_name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).default(false).notNull(),
  image: text('image'),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: integer('ban_expires', { mode: 'timestamp_ms' }),
  must_change_password: integer('must_change_password', { mode: 'boolean' }).default(false).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(now).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(now).$onUpdate(() => new Date()).notNull()
})

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  token: text('token').notNull().unique(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  impersonatedBy: text('impersonated_by'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(now).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$onUpdate(() => new Date()).notNull()
}, table => [index('session_user_id_idx').on(table.userId)])

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(now).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$onUpdate(() => new Date()).notNull()
}, table => [index('account_user_id_idx').on(table.userId)])

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(now).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(now).$onUpdate(() => new Date()).notNull()
}, table => [index('verification_identifier_idx').on(table.identifier)])

// Every account belongs to someone from the salon; clients have no accounts. The owner can have a profile too.
export const employee = sqliteTable('employee', {
  user_id: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  job_title: text('job_title').notNull(),
  rating_average: real('rating_average').default(0).notNull(),
  rating_count: integer('rating_count').default(0).notNull(),
  active: integer('active', { mode: 'boolean' }).default(true).notNull()
})

export const category = sqliteTable('category', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique()
})

export const employee_category = sqliteTable('employee_category', {
  employee_id: text('employee_id').notNull().references(() => employee.user_id, { onDelete: 'cascade' }),
  category_id: integer('category_id').notNull().references(() => category.id, { onDelete: 'cascade' })
}, table => [
  primaryKey({ columns: [table.employee_id, table.category_id] }),
  index('employee_category_category_id_idx').on(table.category_id)
])

// Times are local salon time as "HH:MM", so string comparison orders them. One interval per day.
// weekday: 0 is Monday, 6 is Sunday.
export const work_hours = sqliteTable('work_hours', {
  employee_id: text('employee_id').notNull().references(() => employee.user_id, { onDelete: 'cascade' }),
  weekday: integer('weekday').notNull(),
  start_time: text('start_time').notNull(),
  end_time: text('end_time').notNull()
}, table => [
  primaryKey({ columns: [table.employee_id, table.weekday] }),
  check('work_hours_weekday_check', sql`${table.weekday} between 0 and 6`),
  check('work_hours_time_check', sql`${table.start_time} < ${table.end_time}`)
])

// The salon's weekly opening hours, in the same format as work_hours; a weekday without a row is closed.
export const opening_hours = sqliteTable('opening_hours', {
  weekday: integer('weekday').primaryKey(),
  start_time: text('start_time').notNull(),
  end_time: text('end_time').notNull()
}, table => [
  check('opening_hours_weekday_check', sql`${table.weekday} between 0 and 6`),
  check('opening_hours_time_check', sql`${table.start_time} < ${table.end_time}`)
])

// One row for the whole salon, created by the first save; until then the defaults in the code apply.
export const salon_settings = sqliteTable('salon_settings', {
  id: integer('id').primaryKey(),
  visit_break_minutes: integer('visit_break_minutes').notNull()
}, table => [
  check('salon_settings_id_check', sql`${table.id} = 1`),
  check('salon_settings_visit_break_check', sql`${table.visit_break_minutes} >= 0`)
])

// Replaces the weekly hours on one date ("YYYY-MM-DD"); null times mean a day off.
export const schedule_override = sqliteTable('schedule_override', {
  employee_id: text('employee_id').notNull().references(() => employee.user_id, { onDelete: 'cascade' }),
  date: text('date').notNull(),
  start_time: text('start_time'),
  end_time: text('end_time')
}, table => [
  primaryKey({ columns: [table.employee_id, table.date] }),
  // SQLite lets a check that evaluates to null pass, so one missing time must not slip through the comparison.
  check('schedule_override_time_check', sql`(${table.start_time} is null and ${table.end_time} is null) or coalesce(${table.start_time} < ${table.end_time}, false)`)
])

// Services are never deleted, so future bookings keep pointing at them. Ones the salon no longer offers are
// deactivated, or archived to take them off the panel list too; an archived service is always inactive.
// The category matches a service with the employees who can perform it. Prices are whole złoty.
export const service = sqliteTable('service', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  category_id: integer('category_id').notNull().references(() => category.id),
  price: integer('price').notNull(),
  duration_minutes: integer('duration_minutes').notNull(),
  active: integer('active', { mode: 'boolean' }).default(true).notNull(),
  archived_at: integer('archived_at', { mode: 'timestamp_ms' })
}, table => [
  index('service_category_id_idx').on(table.category_id),
  check('service_price_check', sql`${table.price} >= 0`),
  check('service_duration_check', sql`${table.duration_minutes} > 0`),
  check('service_archived_check', sql`${table.archived_at} is null or ${table.active} = 0`)
])

// end_time and price are copied from the service when the visit is booked, so editing the service later does not
// change visits clients already agreed to. No cascade: an employee or service with visits cannot be deleted.
export const booking = sqliteTable('booking', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  employee_id: text('employee_id').notNull().references(() => employee.user_id),
  service_id: integer('service_id').notNull().references(() => service.id),
  date: text('date').notNull(),
  start_time: text('start_time').notNull(),
  end_time: text('end_time').notNull(),
  price: integer('price').notNull(),
  client_name: text('client_name').notNull(),
  client_last_name: text('client_last_name').notNull(),
  client_phone: text('client_phone').notNull(),
  client_email: text('client_email').notNull(),
  // Random, known only to the client's open dialog, so a repeated request finds the visit it already booked.
  attempt_id: text('attempt_id').notNull(),
  created_at: integer('created_at', { mode: 'timestamp_ms' }).default(now).notNull()
}, table => [
  index('booking_employee_id_date_idx').on(table.employee_id, table.date),
  index('booking_service_id_idx').on(table.service_id),
  check('booking_time_check', sql`${table.start_time} < ${table.end_time}`),
  check('booking_price_check', sql`${table.price} >= 0`)
])

export const user_permission = sqliteTable('user_permission', {
  user_id: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  permission: text('permission').notNull()
}, table => [primaryKey({ columns: [table.user_id, table.permission] })])
