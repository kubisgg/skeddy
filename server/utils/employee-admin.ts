import { and, eq, inArray, ne } from 'drizzle-orm'
import { account, category, employee, employee_category, session, user, user_permission } from '../database/schema.ts'
import { isAdmin } from '../../shared/utils/account-rules.ts'
import { parseEmployeeInput, type EmployeeInput } from '../../shared/utils/employee-rules.ts'
import { auth } from './auth.ts'
import { useDb } from './db.ts'
import { findPanelEmployee } from './employees.ts'
import { generatePassword } from './generated-password.ts'

type Db = ReturnType<typeof useDb>
type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Validates a request body with the rules the form uses, or throws 400 naming every invalid field. */
export function readEmployeeInput(body: unknown) {
  const result = parseEmployeeInput(body)
  if (result.issues) {
    const fields = result.issues.map(issue => `${issue.field} (${issue.code})`).join(', ')
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: `Invalid fields: ${fields}`, data: { issues: result.issues } })
  }
  return result.data
}

function notFound() {
  return createError({ statusCode: 404, statusMessage: 'Not Found', message: 'No such employee' })
}

// Called inside the write transaction: better-sqlite3 runs it synchronously, so no other request can take
// the email or delete a category between the check and the insert.
function assertEmailFree(db: Transaction, email: string, exceptUserId = '') {
  const taken = db.select({ id: user.id }).from(user).where(and(eq(user.email, email), ne(user.id, exceptUserId))).get()
  if (taken) {
    throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'The email is already used by another account', data: { field: 'email' } })
  }
}

function assertCategoriesExist(db: Transaction, ids: number[]) {
  const found = db.select({ id: category.id }).from(category).where(inArray(category.id, ids)).all()
  if (found.length !== ids.length) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Unknown category', data: { field: 'category_ids' } })
  }
}

function replaceLinks(tx: Transaction, userId: string, input: EmployeeInput, admin: boolean) {
  tx.delete(employee_category).where(eq(employee_category.employee_id, userId)).run()
  if (input.category_ids.length) {
    tx.insert(employee_category).values(input.category_ids.map(category_id => ({ employee_id: userId, category_id }))).run()
  }
  tx.delete(user_permission).where(eq(user_permission.user_id, userId)).run()
  // The admin role already has every permission, so rows for it would only go stale.
  if (!admin && input.permissions.length) {
    tx.insert(user_permission).values(input.permissions.map(permission => ({ user_id: userId, permission }))).run()
  }
}

/**
 * Bans a deactivated account, which ends its sessions and blocks sign-in, and lifts the ban on reactivation.
 * The owner is never banned: deactivating them only takes them off the booking list.
 */
async function syncBan(userId: string, headers: Headers) {
  const row = useDb().select({ role: user.role, banned: user.banned, active: employee.active })
    .from(user).innerJoin(employee, eq(employee.user_id, user.id)).where(eq(user.id, userId)).get()!
  if (isAdmin(row.role)) {
    return
  }
  if (!row.active && !row.banned) {
    await auth.api.banUser({ body: { userId }, headers })
  } else if (row.active && row.banned) {
    await auth.api.unbanUser({ body: { userId }, headers })
  }
}

/**
 * Creates the account and its employee profile in one transaction. `headers` are the owner's request
 * headers, which the admin plugin checks. The password is returned once and stored only as a hash.
 */
export async function createEmployee(input: EmployeeInput, headers: Headers) {
  const password = generatePassword()
  const hash = await (await auth.$context).password.hash(password)
  const userId = crypto.randomUUID()

  useDb().transaction((tx) => {
    assertEmailFree(tx, input.email)
    assertCategoriesExist(tx, input.category_ids)
    tx.insert(user).values({ id: userId, name: input.name, last_name: input.last_name, email: input.email, role: 'user', must_change_password: true }).run()
    tx.insert(account).values({ id: crypto.randomUUID(), accountId: userId, providerId: 'credential', userId, password: hash, updatedAt: new Date() }).run()
    tx.insert(employee).values({ user_id: userId, job_title: input.job_title, active: input.active }).run()
    replaceLinks(tx, userId, input, false)
  })
  await syncBan(userId, headers)
  return { employee: findPanelEmployee(userId)!, password }
}

export async function updateEmployee(userId: string, input: EmployeeInput, headers: Headers) {
  const current = findPanelEmployee(userId)
  if (!current) {
    throw notFound()
  }

  useDb().transaction((tx) => {
    assertEmailFree(tx, input.email, userId)
    assertCategoriesExist(tx, input.category_ids)
    tx.update(user).set({ name: input.name, last_name: input.last_name, email: input.email }).where(eq(user.id, userId)).run()
    tx.update(employee).set({ job_title: input.job_title, active: input.active }).where(eq(employee.user_id, userId)).run()
    replaceLinks(tx, userId, input, current.is_admin)
  })
  await syncBan(userId, headers)
  return findPanelEmployee(userId)!
}

/** Sets a new generated password, signs the employee out everywhere and makes them choose their own on next sign-in. */
export async function resetEmployeePassword(userId: string, ownerId: string) {
  if (!findPanelEmployee(userId)) {
    throw notFound()
  }
  if (userId === ownerId) {
    // Resetting would end the owner's own session right after showing the password.
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Change your own password in the settings instead' })
  }
  const password = generatePassword()
  const hash = await (await auth.$context).password.hash(password)
  // One transaction: an old session that outlived the flag could otherwise set its own password through
  // POST /api/panel/password before being signed out.
  useDb().transaction((tx) => {
    tx.update(account).set({ password: hash }).where(and(eq(account.userId, userId), eq(account.providerId, 'credential'))).run()
    tx.update(user).set({ must_change_password: true }).where(eq(user.id, userId)).run()
    tx.delete(session).where(eq(session.userId, userId)).run()
  })
  return password
}
