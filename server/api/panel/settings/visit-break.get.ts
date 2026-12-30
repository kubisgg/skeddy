import { requireAdmin } from '../../../utils/panel-access.ts'
import { readSalonSettings } from '../../../utils/salon-settings.ts'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return readSalonSettings()
})
