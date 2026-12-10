import { rmSync } from 'node:fs'
import { requireAuthSecret } from '../server/utils/auth-secret.ts'
import { databasePath } from '../server/utils/db.ts'

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to reset the database with NODE_ENV=production.')
  process.exit(1)
}

// Checked before the delete: seeding needs auth, and failing after the delete would leave no database at all.
try {
  requireAuthSecret()
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}

const path = databasePath()
for (const file of [path, `${path}-wal`, `${path}-shm`]) {
  rmSync(file, { force: true })
}
console.log(`Deleted ${path}`)

// The script never builds redirect URLs, so any origin silences Better Auth's missing base URL warning.
process.env.BETTER_AUTH_URL ||= 'http://localhost:3000'

// Imported after the delete: loading auth opens the database and runs migrations.
const { eq } = await import('drizzle-orm')
const { auth } = await import('../server/utils/auth.ts')
const { useDb } = await import('../server/utils/db.ts')
const { category, employee, employee_category, opening_hours, schedule_override, service, user: userTable, user_permission, work_hours } = await import('../server/database/schema.ts')
const { salonToday } = await import('../shared/utils/schedule-rules.ts')
const { seedCategories, seedOpeningHours, seedServices, seedStaff } = await import('./seed-data.ts')

const db = useDb()
const password = 'ZAQ!2wsx'

db.insert(opening_hours).values(seedOpeningHours).run()
const categoryIds = new Map(seedCategories.map(name => [name, db.insert(category).values({ name }).returning().get().id]))
db.insert(service).values(seedServices.map(({ category: categoryName, ...details }) => ({ ...details, category_id: categoryIds.get(categoryName)! }))).run()
console.log(`Created ${seedServices.length} services`)

// Override dates are relative to today, so the public calendar always shows some of them.
const [year, month, day] = salonToday().split('-').map(Number) as [number, number, number]
function dateInDays(days: number) {
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

for (const staff of seedStaff) {
  const { user } = await auth.api.createUser({
    body: { email: staff.email, password, role: staff.role, name: staff.name, data: { last_name: staff.last_name } }
  })
  if (staff.permissions.length) {
    db.insert(user_permission).values(staff.permissions.map(permission => ({ user_id: user.id, permission }))).run()
  }
  const { profile } = staff
  db.insert(employee).values({ user_id: user.id, ...profile.details }).run()
  db.insert(employee_category).values(profile.categories.map(name => ({ employee_id: user.id, category_id: categoryIds.get(name)! }))).run()
  db.insert(work_hours).values(profile.hours.map(hours => ({ employee_id: user.id, ...hours }))).run()
  if (profile.overrides.length) {
    db.insert(schedule_override).values(profile.overrides.map(({ in_days, ...times }) => ({ employee_id: user.id, date: dateInDays(in_days), ...times }))).run()
  }
  // The panel bans deactivated accounts through the admin plugin, which needs a signed-in admin; this matches its result.
  if (!profile.details.active) {
    db.update(userTable).set({ banned: true, banReason: 'No reason' }).where(eq(userTable.id, user.id)).run()
  }
  console.log(`Created ${staff.role} ${staff.email} / ${password}`)
}

console.log('Restart a running dev server: it still holds the deleted database file.')
