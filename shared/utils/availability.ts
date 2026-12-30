import { salonToday, weekdayOf, type DateHours, type TimeRange, type WeekdayHours } from './schedule-rules.ts'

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

/** Visits start on this grid, counted from the start of `availableHours`, so from the opening time when the employee starts earlier. */
const slotStepMinutes = 15

/** How far ahead clients can look for a free time; the employee calendar on the salon page shows the same days. */
export const availabilityDays = 28

/** A visit starts at least this long from now, so the client has time to get to the salon. */
const bookingLeadMinutes = 30

/** Minutes between an employee's two visits, to clean up and get ready for the next client; the admin sets them for the whole salon. */
export const defaultVisitBreak = 10
export const visitBreakLimits = {
  max: 60,
  step: 5
} as const

export function isVisitBreak(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= visitBreakLimits.max && (value as number) % visitBreakLimits.step === 0
}

/** The date `days` after `date`, both "YYYY-MM-DD". */
export function addDays(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

const salonTimeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number) as [number, number]
  return hours * 60 + minutes
}

/** Minutes since midnight in the salon at `now`. */
export function salonMinutes(now = new Date()) {
  return toMinutes(salonTimeFormatter.format(now))
}

/** Whether the salon clock ever shows `time` on `date`: when the clocks go forward, 02:00 to 02:59 is skipped. */
export function isOnSalonClock(date: string, time: string) {
  const utc = Date.parse(`${date}T${time}:00Z`)
  // Poland is one hour ahead of UTC in winter and two in summer.
  return [1, 2].some(offset => salonMinutes(new Date(utc - offset * 3_600_000)) === toMinutes(time))
}

/** The salon date and minute from which visits may start. */
export interface BookingCutoff {
  date: string
  minutes: number
}

/**
 * `bookingLeadMinutes` from `now`, rounded up to a whole minute and read on the salon clock.
 * Adding real time before converting keeps it right across midnight and DST changes.
 */
export function bookingCutoff(now = new Date()): BookingCutoff {
  const cutoff = new Date(Math.ceil((now.getTime() + bookingLeadMinutes * 60_000) / 60_000) * 60_000)
  return { date: salonToday(cutoff), minutes: salonMinutes(cutoff) }
}

/** The first minute of `date` a visit may start at; past the end of the day when the whole date is too soon. */
export function earliestStart(date: string, cutoff: BookingCutoff) {
  return date < cutoff.date ? 24 * 60 : date === cutoff.date ? cutoff.minutes : 0
}

export function toTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** Minutes since midnight of the day in question: negative on the day before, over 24 hours on the day after. */
export interface MinuteRange {
  from: number
  to: number
}

/**
 * Start times ("HH:MM") on one day when a visit of `duration` minutes fits entirely inside `hours`
 * and leaves `visitBreak` minutes before and after each of the `busy` ranges. Starts before `earliest` (minutes since midnight) are dropped.
 */
export function freeSlots(hours: TimeRange | null, duration: number, visitBreak: number, busy: MinuteRange[] = [], earliest = 0): string[] {
  if (!hours) {
    return []
  }
  const end = toMinutes(hours.end_time)
  const slots: string[] = []
  for (let start = toMinutes(hours.start_time); start + duration <= end; start += slotStepMinutes) {
    const finish = start + duration
    if (start >= earliest && !busy.some(({ from, to }) => start < to + visitBreak && from < finish + visitBreak)) {
      slots.push(toTime(start))
    }
  }
  return slots
}
