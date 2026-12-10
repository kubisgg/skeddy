import { requirePermission } from '../../../utils/panel-access.ts'
import { readServiceInput, updateService } from '../../../utils/services.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'services')
  const input = readServiceInput(await readBody(event))
  return updateService(getRouterParam(event, 'id')!, input)
})
