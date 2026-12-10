import { requirePermission } from '../../../../utils/panel-access.ts'
import { readSchedule } from '../../../../utils/schedules.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'schedules')
  return readSchedule(getRouterParam(event, 'id')!)
})
