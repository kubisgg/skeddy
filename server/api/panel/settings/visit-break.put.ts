import { requireAdmin } from '../../../utils/panel-access.ts'
import { saveVisitBreak } from '../../../utils/salon-settings.ts'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return saveVisitBreak(await readBody(event))
})
