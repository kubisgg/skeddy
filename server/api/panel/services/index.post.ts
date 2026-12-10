import { requirePermission } from '../../../utils/panel-access.ts'
import { createService, readServiceInput } from '../../../utils/services.ts'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'services')
  const input = readServiceInput(await readBody(event))
  setResponseStatus(event, 201)
  return createService(input)
})
