import { describe, expect, it } from 'vitest'
import { isDate, openingHoursConflict, parseOverrideInput, parseWeekInput, weekdayOf } from '../../shared/utils/schedule-rules.ts'

const closed = null
function day<T = string>(start_time: T, end_time: T) {
  return { start_time, end_time }
}

describe('parseWeekInput', () => {
  it('returns the open days of a valid week', () => {
    const week = [day('10:00', '18:00'), closed, closed, closed, closed, day('09:00', '14:30'), closed]
    expect(parseWeekInput(week)).toEqual({ data: [
      { weekday: 0, start_time: '10:00', end_time: '18:00' },
      { weekday: 5, start_time: '09:00', end_time: '14:30' }
    ] })
  })

  it.each([
    ['not a list', { 0: null }],
    ['six days', Array(6).fill(null)],
    ['eight days', Array(8).fill(null)]
  ])('refuses a week that is %s', (_, value) => {
    expect(parseWeekInput(value)).toEqual({ issues: [{ weekday: null, code: 'invalid' }] })
  })

  it('names every invalid day', () => {
    const week = [day('9:00', '18:00'), day('24:00', '25:00'), day('18:00', '10:00'), day('10:00', '10:00'), 'all day', day<unknown>('10:00', undefined), closed]
    expect(parseWeekInput(week).issues).toEqual([
      { weekday: 0, code: 'invalid' },
      { weekday: 1, code: 'invalid' },
      { weekday: 2, code: 'order' },
      { weekday: 3, code: 'order' },
      { weekday: 4, code: 'invalid' },
      { weekday: 5, code: 'invalid' }
    ])
  })
})

describe('parseOverrideInput', () => {
  const today = '2030-01-10'

  it('reads other hours and a day off', () => {
    expect(parseOverrideInput({ date: today, start_time: '10:00', end_time: '14:00' }, today))
      .toEqual({ data: { date: today, start_time: '10:00', end_time: '14:00' } })
    expect(parseOverrideInput({ date: '2030-02-28' }, today))
      .toEqual({ data: { date: '2030-02-28', start_time: null, end_time: null } })
  })

  it.each([
    ['not a real date', { date: '2030-02-30' }, [{ field: 'date', code: 'invalid' }]],
    ['in another format', { date: '10.01.2030' }, [{ field: 'date', code: 'invalid' }]],
    ['missing', null, [{ field: 'date', code: 'invalid' }]],
    ['before today', { date: '2030-01-09' }, [{ field: 'date', code: 'past' }]],
    ['with one time missing', { date: today, start_time: '10:00', end_time: null }, [{ field: 'hours', code: 'invalid' }]],
    ['with the end before the start', { date: today, start_time: '14:00', end_time: '10:00' }, [{ field: 'hours', code: 'order' }]]
  ])('refuses an override %s', (_, value, issues) => {
    expect(parseOverrideInput(value, today)).toEqual({ issues })
  })
})

describe('dates', () => {
  it('counts weekdays from Monday', () => {
    expect(['2030-01-07', '2030-01-12', '2030-01-13'].map(weekdayOf)).toEqual([0, 5, 6])
  })

  it.each(['2028-02-29', '2030-12-31'])('accepts %s', (date) => {
    expect(isDate(date)).toBe(true)
  })

  it.each(['2030-02-29', '2030-13-01', '2030-1-1', 20300101])('refuses %s', (date) => {
    expect(isDate(date)).toBe(false)
  })
})

describe('openingHoursConflict', () => {
  const openingHours = [{ weekday: 0, start_time: '10:00', end_time: '20:00' }]

  it.each([
    ['inside the opening hours', day('10:00', '20:00'), 0, undefined],
    ['starting before opening', day('09:30', '18:00'), 0, 'outside'],
    ['ending after closing', day('12:00', '20:30'), 0, 'outside'],
    ['on a closed day', day('10:00', '14:00'), 6, 'closed']
  ] as const)('reports hours %s', (_, hours, weekday, expected) => {
    expect(openingHoursConflict(hours, weekday, openingHours)).toBe(expected)
  })
})
