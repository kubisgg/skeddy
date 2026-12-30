import { salon_settings } from '../database/schema.ts'
import { defaultVisitBreak, isVisitBreak } from '../../shared/utils/availability.ts'
import { useDb } from './db.ts'

export function readSalonSettings() {
  const saved = useDb().select({ visit_break_minutes: salon_settings.visit_break_minutes }).from(salon_settings).get()
  return saved ?? { visit_break_minutes: defaultVisitBreak }
}

export function saveVisitBreak(body: unknown) {
  const { visit_break_minutes } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!isVisitBreak(visit_break_minutes)) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Invalid visit break' })
  }
  useDb().insert(salon_settings).values({ id: 1, visit_break_minutes })
    .onConflictDoUpdate({ target: salon_settings.id, set: { visit_break_minutes } }).run()
  return readSalonSettings()
}
