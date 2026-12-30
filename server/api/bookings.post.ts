import { createBooking } from '../utils/bookings.ts'

export default defineEventHandler(async (event) => {
  const confirmation = createBooking(await readBody(event))
  setResponseStatus(event, 201)
  return confirmation
})
