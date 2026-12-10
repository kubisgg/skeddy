import { requirePermission } from '../../../../utils/panel-access.ts'
import { archiveService } from '../../../../utils/services.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'services')
  return archiveService(getRouterParam(event, 'id')!)
})
