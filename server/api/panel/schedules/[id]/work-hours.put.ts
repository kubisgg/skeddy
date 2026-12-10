import { requirePermission } from '../../../../utils/panel-access.ts'
import { replaceWorkHours } from '../../../../utils/schedules.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'schedules')
  return replaceWorkHours(getRouterParam(event, 'id')!, await readBody(event))
})
