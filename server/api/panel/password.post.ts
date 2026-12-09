import { setRequiredPassword } from '../../utils/required-password.ts'

export default defineEventHandler(async (event) => {
  await setRequiredPassword(event.headers, await readBody(event))
  setResponseStatus(event, 204)
})
