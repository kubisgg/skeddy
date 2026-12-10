import { weekdayOf, type DateHours, type TimeRange, type WeekdayHours } from './schedule-rules.ts'

export interface Schedule {
  work_hours: WeekdayHours[]
  schedule_overrides: DateHours[]
}

/** The employee's own hours on `date`, before the opening hours apply: an override for the date wins over the weekly hours; null is a day off. */
export function ownHours(date: string, schedule: Schedule): TimeRange | null {
  const own = schedule.schedule_overrides.find(entry => entry.date === date)
    ?? schedule.work_hours.find(entry => entry.weekday === weekdayOf(date))
  return own?.start_time && own.end_time ? { start_time: own.start_time, end_time: own.end_time } : null
}

/**
 * The hours on `date` (YYYY-MM-DD) when the employee can take clients, or null when they cannot.
 * Their own hours (an override for the date, else the weekly hours) are cut to the salon's opening
 * hours, so a day the salon is closed is never available, whatever the employee has entered.
 */
export function availableHours(date: string, schedule: Schedule, openingHours: WeekdayHours[]): TimeRange | null {
  const own = ownHours(date, schedule)
  const open = openingHours.find(entry => entry.weekday === weekdayOf(date))
  if (!own || !open) {
    return null
  }
  const start_time = own.start_time > open.start_time ? own.start_time : open.start_time
  const end_time = own.end_time < open.end_time ? own.end_time : open.end_time
  return start_time < end_time ? { start_time, end_time } : null
}
