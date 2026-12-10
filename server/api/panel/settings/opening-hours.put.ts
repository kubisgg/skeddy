import { requireAdmin } from '../../../utils/panel-access.ts'
import { replaceOpeningHours } from '../../../utils/schedules.ts'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return replaceOpeningHours(await readBody(event))
})
