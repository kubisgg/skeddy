import { requirePermission } from '../../../../../utils/panel-access.ts'
import { saveOverride } from '../../../../../utils/schedules.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'schedules')
  return saveOverride(getRouterParam(event, 'id')!, await readBody(event), getRouterParam(event, 'date')!)
})
