import { requireEmployee } from '../../utils/panel-access.ts'
import { readSchedule } from '../../utils/schedules.ts'

export default defineEventHandler(async event => readSchedule((await requireEmployee(event)).id))
