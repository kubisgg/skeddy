import { and, eq } from 'drizzle-orm'
import { employee, user_permission } from '../database/schema.ts'
import { isAdmin } from '../../shared/utils/account-rules.ts'
import { isPermission, permissions as allPermissions, type Permission } from '../../shared/utils/permissions.ts'
import { auth } from './auth.ts'
import { useDb } from './db.ts'

// Only the request headers are read, so tests can pass a plain object instead of a full H3Event.
type RequestEvent = { headers: Headers }

/** Returns the signed-in staff member, or throws 401 without a session and 403 until a forced password change is done. */
export async function requireStaff(event: RequestEvent) {
  const session = await auth.api.getSession({ headers: event.headers })
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Sign in first' })
  }
  if (session.user.must_change_password) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Change the password first' })
  }
  return session.user
}

function forbidden() {
  return createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied' })
}

export async function requireAdmin(event: RequestEvent) {
  const user = await requireStaff(event)
  if (!isAdmin(user.role)) {
    throw forbidden()
  }
  return user
}

export async function requirePermission(event: RequestEvent, permission: Permission) {
  const user = await requireStaff(event)
  if (isAdmin(user.role)) {
    return user
  }
  const granted = useDb().select().from(user_permission)
    .where(and(eq(user_permission.user_id, user.id), eq(user_permission.permission, permission))).get()
  if (!granted) {
    throw forbidden()
  }
  return user
}

/** For the employee's own pages: staff with an active employee profile. */
export async function requireEmployee(event: RequestEvent) {
  const user = await requireStaff(event)
  if (!panelAccess(user).isEmployee) {
    throw forbidden()
  }
  return user
}

/** What the panel shows the signed-in staff member: the admin sees everything, others what they were granted. */
export function panelAccess(staff: { id: string, role?: string | null }) {
  const db = useDb()
  const profile = db.select({ active: employee.active }).from(employee).where(eq(employee.user_id, staff.id)).get()
  const admin = isAdmin(staff.role)
  const granted = admin
    ? [...allPermissions]
    : db.select({ permission: user_permission.permission }).from(user_permission).where(eq(user_permission.user_id, staff.id)).all()
        .map(row => row.permission).filter(isPermission)
  return { isAdmin: admin, isEmployee: profile?.active ?? false, permissions: granted }
}
