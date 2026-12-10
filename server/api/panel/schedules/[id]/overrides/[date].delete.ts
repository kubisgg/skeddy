import { requirePermission } from '../../../../../utils/panel-access.ts'
import { deleteOverride } from '../../../../../utils/schedules.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'schedules')
  return deleteOverride(getRouterParam(event, 'id')!, getRouterParam(event, 'date')!)
})
