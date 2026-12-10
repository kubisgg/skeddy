import { requirePermission } from '../../../utils/panel-access.ts'
import { listPanelServices } from '../../../utils/services.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'services')
  return listPanelServices()
})
