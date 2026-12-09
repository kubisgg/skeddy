import { listPanelEmployees } from '../../../utils/employees.ts'
import { requireAdmin } from '../../../utils/panel-access.ts'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return listPanelEmployees()
})
