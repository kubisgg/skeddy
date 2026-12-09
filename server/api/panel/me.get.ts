import { panelAccess, requireStaff } from '../../utils/panel-access.ts'

export default defineEventHandler(async event => panelAccess(await requireStaff(event)))
