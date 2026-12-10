import type { TimeRange, WeekdayHours } from '~~/shared/utils/schedule-rules'

/** Why some of `hours` cannot be booked, or undefined when the salon is open for all of them. */
export function openingHoursWarning(hours: TimeRange, weekday: number, openingHours: WeekdayHours[]) {
  const conflict = openingHoursConflict(hours, weekday, openingHours)
  if (conflict === 'closed') {
    return 'Salon jest wtedy zamknięty, więc klienci nie umówią się w tym dniu.'
  }
  if (conflict === 'outside') {
    const open = openingHours.find(entry => entry.weekday === weekday)!
    return `Wykracza poza godziny otwarcia (${open.start_time}–${open.end_time}). Klienci umówią się tylko w części wspólnej.`
  }
  return undefined
}
