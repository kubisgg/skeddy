import { resetEmployeePassword } from '../../../../utils/employee-admin.ts'
import { requireAdmin } from '../../../../utils/panel-access.ts'

export default defineEventHandler(async (event) => {
  const owner = await requireAdmin(event)
  return { password: await resetEmployeePassword(getRouterParam(event, 'id')!, owner.id, event.headers) }
})
