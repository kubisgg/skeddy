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
const { auth } = await import('../server/utils/auth.ts')

const password = 'ZAQ!2wsx'
const accounts = [
  { email: 'admin@skeddy.local', name: 'Admin', last_name: 'Account', role: 'admin' },
  { email: 'user@skeddy.local', name: 'User', last_name: 'Account', role: 'user' }
] as const

for (const { email, name, last_name, role } of accounts) {
  await auth.api.createUser({ body: { email, password, role, name, data: { last_name } } })
  console.log(`Created ${role} ${email} / ${password}`)
}

console.log('Restart a running dev server: it still holds the deleted database file.')
