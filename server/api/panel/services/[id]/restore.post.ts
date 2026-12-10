import { requirePermission } from '../../../../utils/panel-access.ts'
import { restoreService } from '../../../../utils/services.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'services')
  return restoreService(getRouterParam(event, 'id')!)
})
