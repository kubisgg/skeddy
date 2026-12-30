import { and, eq } from 'drizzle-orm'
import { booking, service, user } from '../database/schema.ts'
import { toMinutes, toTime } from '../../shared/utils/availability.ts'
import { parseBookingInput, type BookingConfirmation, type BookingInput } from '../../shared/utils/booking-rules.ts'
import { loadAvailability } from './availability.ts'
import { useDb } from './db.ts'

/** The visit this attempt has already booked. Every field must match, so choosing another time is a new visit. */
function findBooked({ attempt_id, employee_id, service_id, date, start_time }: BookingInput) {
  const found = useDb().select({
    id: booking.id,
    service: service.name,
    employee: { name: user.name, last_name: user.last_name },
    end_time: booking.end_time,
    price: booking.price
  })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.service_id))
    .innerJoin(user, eq(user.id, booking.employee_id))
    .where(and(
      eq(booking.employee_id, employee_id),
      eq(booking.date, date),
      eq(booking.start_time, start_time),
      eq(booking.service_id, service_id),
      eq(booking.attempt_id, attempt_id)
    )).get()
  if (!found) {
    return
  }
  const { id, employee, end_time, price } = found
  const duration_minutes = toMinutes(end_time) - toMinutes(start_time)
  const confirmation: BookingConfirmation = { service: { name: found.service, duration_minutes }, employee, date, start_time, end_time, price }
  return { id, confirmation }
}

export function createBooking(body: unknown, now?: Date): BookingConfirmation {
  const { data, issues } = parseBookingInput(body)
  if (issues) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Invalid booking', data: { issues } })
  }

  // BEGIN IMMEDIATE reserves the writer before anything is read from the same SQLite connection.
  return useDb().transaction((tx) => {
    const { duration_minutes, ...visit } = data
    const { service_id, employee_id, date, start_time, price, client_name, client_last_name, client_phone, client_email } = visit

    // The client repeats a request whose answer got lost, maybe after correcting their details.
    const booked = findBooked(data)
    if (booked) {
      tx.update(booking).set({ client_name, client_last_name, client_phone, client_email }).where(eq(booking.id, booked.id)).run()
      return booked.confirmation
    }

    const { bookable, slotsOn } = loadAvailability(service_id, employee_id, now)
    // 404 like a service that left the offer: what the client agreed to no longer exists, so the page must be loaded again.
    if (price !== bookable.price || duration_minutes !== bookable.duration_minutes) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'The service has changed' })
    }
    if (!slotsOn(date).includes(start_time)) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'This time is not available' })
    }
    tx.insert(booking).values({ ...visit, end_time: toTime(toMinutes(start_time) + duration_minutes) }).run()
    return findBooked(data)!.confirmation
  }, { behavior: 'immediate' })
}
