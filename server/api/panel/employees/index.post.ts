import { createEmployee, readEmployeeInput } from '../../../utils/employee-admin.ts'
import { requireAdmin } from '../../../utils/panel-access.ts'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const input = readEmployeeInput(await readBody(event))
  setResponseStatus(event, 201)
  return await createEmployee(input, event.headers)
})
