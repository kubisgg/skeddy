import { booking } from '../database/schema.ts'
import { toMinutes, toTime } from '../../shared/utils/availability.ts'
import { parseBookingInput, type BookingConfirmation } from '../../shared/utils/booking-rules.ts'
import { loadAvailability } from './availability.ts'
import { useDb } from './db.ts'

export function createBooking(body: unknown, now?: Date): BookingConfirmation {
  const { data, issues } = parseBookingInput(body)
  if (issues) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Invalid booking', data: { issues } })
  }

  // BEGIN IMMEDIATE reserves the writer before loadAvailability reads from the same SQLite connection.
  return useDb().transaction((tx) => {
    const { service_id, employee_id, date, start_time } = data
    const { bookable, staff, slotsOn } = loadAvailability(service_id, employee_id, now)
    if (!slotsOn(date).includes(start_time)) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'This time is not available' })
    }

    const { name, duration_minutes, price } = bookable
    const end_time = toTime(toMinutes(start_time) + duration_minutes)
    tx.insert(booking).values({ ...data, end_time, price }).run()
    return {
      service: { name, duration_minutes },
      employee: { name: staff.name, last_name: staff.last_name },
      date,
      start_time,
      end_time,
      price
    }
  }, { behavior: 'immediate' })
}
