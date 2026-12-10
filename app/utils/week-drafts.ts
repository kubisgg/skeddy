import type { TimeRange, WeekdayHours } from '~~/shared/utils/schedule-rules'

/** One row of a week form; a closed day keeps its times, so switching it back on restores them. */
export interface DayDraft extends TimeRange {
  open: boolean
}

const fallbackHours = { start_time: '10:00', end_time: '18:00' }

/** Seven rows, Monday first. Closed days start from `suggested` hours for their weekday, if any. */
export function toDrafts(hours: WeekdayHours[], suggested: WeekdayHours[] = []): DayDraft[] {
  return weekdayNames.map((_, weekday) => {
    const saved = hours.find(entry => entry.weekday === weekday)
    const { start_time, end_time } = saved ?? suggested.find(entry => entry.weekday === weekday) ?? fallbackHours
    return { open: !!saved, start_time, end_time }
  })
}

/** The body the week endpoints take: seven entries, null for a closed day. */
export function fromDrafts(drafts: DayDraft[]): (TimeRange | null)[] {
  return drafts.map(({ open, start_time, end_time }) => open ? { start_time, end_time } : null)
}
