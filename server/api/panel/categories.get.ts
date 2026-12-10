import { listCategories } from '../../utils/employees.ts'
import { requirePermission } from '../../utils/panel-access.ts'

// The employee form (admin only) and the service form both pick categories; the admin has every permission.
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'services')
  return listCategories()
})
