// Shared by the schedule forms and the panel API, so both accept exactly the same values.
// Times are local salon time as "HH:MM" and dates are "YYYY-MM-DD", so string comparison orders them.

export interface TimeRange {
  start_time: string
  end_time: string
}

export interface WeekdayHours extends TimeRange {
  /** 0 is Monday, 6 is Sunday. */
  weekday: number
}

/** Hours for one date; null times mean a day off. */
export interface DateHours {
  date: string
  start_time: string | null
  end_time: string | null
}

const salonDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' })

/** Today's date in the salon as `YYYY-MM-DD`. */
export function salonToday(now = new Date()) {
  return salonDateFormatter.format(now)
}

type RangeIssueCode = 'invalid' | 'order'

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

/** Only real calendar dates pass, so 2027-02-30 does not. */
export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

export function weekdayOf(date: string) {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
}

export function timeRangeProblem(start: unknown, end: unknown): RangeIssueCode | undefined {
  if (!isTime(start) || !isTime(end)) {
    return 'invalid'
  }
  return start < end ? undefined : 'order'
}

interface WeekIssue {
  /** null when the week itself is not a list of seven days. */
  weekday: number | null
  code: RangeIssueCode
}

type WeekParseResult = { data: WeekdayHours[], issues?: undefined } | { data?: undefined, issues: WeekIssue[] }

/** Reads seven entries, Monday first, each `{ start_time, end_time }` or null for a closed day; returns only the open days. */
export function parseWeekInput(value: unknown): WeekParseResult {
  if (!Array.isArray(value) || value.length !== 7) {
    return { issues: [{ weekday: null, code: 'invalid' }] }
  }
  const issues: WeekIssue[] = []
  const data: WeekdayHours[] = []
  value.forEach((day: unknown, weekday) => {
    if (day === null) {
      return
    }
    const { start_time, end_time } = (typeof day === 'object' ? day : {}) as Record<string, unknown>
    const code = timeRangeProblem(start_time, end_time)
    if (code) {
      issues.push({ weekday, code })
    } else {
      data.push({ weekday, start_time: start_time as string, end_time: end_time as string })
    }
  })
  return issues.length ? { issues } : { data }
}

interface OverrideIssue {
  field: 'date' | 'hours'
  code: RangeIssueCode | 'past'
}

type OverrideParseResult = { data: DateHours, issues?: undefined } | { data?: undefined, issues: OverrideIssue[] }

/** Reads `{ date, start_time, end_time }` for a date from `today` on; both times null make a day off. */
export function parseOverrideInput(value: unknown, today: string): OverrideParseResult {
  const { date, start_time = null, end_time = null } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const issues: OverrideIssue[] = []
  if (!isDate(date)) {
    issues.push({ field: 'date', code: 'invalid' })
  } else if (date < today) {
    issues.push({ field: 'date', code: 'past' })
  }
  const dayOff = start_time === null && end_time === null
  const code = dayOff ? undefined : timeRangeProblem(start_time, end_time)
  if (code) {
    issues.push({ field: 'hours', code })
  }
  if (issues.length) {
    return { issues }
  }
  return { data: { date: date as string, start_time: start_time as string | null, end_time: end_time as string | null } }
}

/**
 * Why `hours` on `weekday` would not all be bookable: the salon is closed that day, or the hours reach
 * outside its opening hours. Saving still works, so changing the opening hours never breaks a schedule.
 */
export function openingHoursConflict(hours: TimeRange, weekday: number, openingHours: WeekdayHours[]): 'closed' | 'outside' | undefined {
  const open = openingHours.find(entry => entry.weekday === weekday)
  if (!open) {
    return 'closed'
  }
  return hours.start_time < open.start_time || hours.end_time > open.end_time ? 'outside' : undefined
}
