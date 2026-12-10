import { weekdayOf, type DateHours, type TimeRange, type WeekdayHours } from './schedule-rules.ts'

export interface Schedule {
  work_hours: WeekdayHours[]
  schedule_overrides: DateHours[]
}

/**
 * The hours on `date` (YYYY-MM-DD) when the employee can take clients, or null when they cannot.
 * Their own hours (an override for the date, else the weekly hours) are cut to the salon's opening
 * hours, so a day the salon is closed is never available, whatever the employee has entered.
 */
export function availableHours(date: string, schedule: Schedule, openingHours: WeekdayHours[]): TimeRange | null {
  const weekday = weekdayOf(date)
  const own = schedule.schedule_overrides.find(entry => entry.date === date)
    ?? schedule.work_hours.find(entry => entry.weekday === weekday)
  const open = openingHours.find(entry => entry.weekday === weekday)
  if (!own?.start_time || !own.end_time || !open) {
    return null
  }
  const start_time = own.start_time > open.start_time ? own.start_time : open.start_time
  const end_time = own.end_time < open.end_time ? own.end_time : open.end_time
  return start_time < end_time ? { start_time, end_time } : null
}
