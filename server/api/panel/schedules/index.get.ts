import { requirePermission } from '../../../utils/panel-access.ts'
import { listScheduleEmployees } from '../../../utils/schedules.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'schedules')
  return listScheduleEmployees()
})
