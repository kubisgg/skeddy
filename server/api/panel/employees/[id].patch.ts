import { readEmployeeInput, updateEmployee } from '../../../utils/employee-admin.ts'
import { requireAdmin } from '../../../utils/panel-access.ts'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const input = readEmployeeInput(await readBody(event))
  return await updateEmployee(getRouterParam(event, 'id')!, input, event.headers)
})
