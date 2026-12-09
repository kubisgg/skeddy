import { and, eq, ne } from 'drizzle-orm'
import { account, session, user } from '../database/schema.ts'
import { passwordProblem } from '../../shared/utils/account-rules.ts'
import { auth } from './auth.ts'
import { useDb } from './db.ts'

/**
 * Replaces the temporary password the owner handed out, without asking for it again: the session itself
 * was opened with it a moment ago. Only allowed while the password change is still required.
 */
export async function setRequiredPassword(headers: Headers, body: unknown) {
  const current = await auth.api.getSession({ headers })
  if (!current) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Sign in first' })
  }
  if (!current.user.must_change_password) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'No password change is required' })
  }

  const newPassword = (body as { new_password?: unknown } | null)?.new_password
  const problem = typeof newPassword === 'string' ? passwordProblem(newPassword) : 'Password must be a string.'
  if (problem) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: problem })
  }

  const db = useDb()
  const userId = current.user.id
  const credential = db.select({ password: account.password }).from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, 'credential'))).get()
  const context = await auth.$context
  // Otherwise the owner, who saw the temporary password, could still sign in as the employee.
  if (credential?.password && await context.password.verify({ hash: credential.password, password: newPassword as string })) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'The new password must differ from the current one.', data: { code: 'SAME_PASSWORD' } })
  }

  const hash = await context.password.hash(newPassword as string)
  db.transaction((tx) => {
    // Another request may have changed the password, or an owner reset signed this session out, while hashing.
    const stillRequired = tx.select({ id: session.id }).from(session).innerJoin(user, eq(user.id, session.userId))
      .where(and(eq(session.id, current.session.id), eq(user.must_change_password, true))).get()
    if (!stillRequired) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'The password was changed in the meantime' })
    }
    tx.update(account).set({ password: hash }).where(and(eq(account.userId, userId), eq(account.providerId, 'credential'))).run()
    tx.update(user).set({ must_change_password: false }).where(eq(user.id, userId)).run()
    // Other sessions were opened with the temporary password too.
    tx.delete(session).where(and(eq(session.userId, userId), ne(session.id, current.session.id))).run()
  })
}
