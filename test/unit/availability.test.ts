import { describe, expect, it } from 'vitest'
import { addDays, availableHours, bookingCutoff, earliestStart, freeSlots, isOnSalonClock, isVisitBreak, ownHours, salonMinutes, toMinutes, type Schedule } from '../../shared/utils/availability.ts'

// Monday to Friday 10–20, Saturday 9–16, Sunday closed.
const openingHours = [
  ...[0, 1, 2, 3, 4].map(weekday => ({ weekday, start_time: '10:00', end_time: '20:00' })),
  { weekday: 5, start_time: '09:00', end_time: '16:00' }
]

// 2030-01-07 is a Monday, 2030-01-12 a Saturday, 2030-01-13 a Sunday.
function schedule(overrides: Schedule['schedule_overrides'] = []): Schedule {
  return {
    work_hours: [
      { weekday: 0, start_time: '12:00', end_time: '18:00' },
      { weekday: 5, start_time: '08:00', end_time: '18:00' },
      { weekday: 6, start_time: '10:00', end_time: '14:00' }
    ],
    schedule_overrides: overrides
  }
}

describe('availableHours', () => {
  it('gives the employee hours when they fall inside the opening hours', () => {
    expect(availableHours('2030-01-07', schedule(), openingHours)).toEqual({ start_time: '12:00', end_time: '18:00' })
  })

  it('cuts hours that reach outside the opening hours to the part they share', () => {
    expect(availableHours('2030-01-12', schedule(), openingHours)).toEqual({ start_time: '09:00', end_time: '16:00' })
  })

  it('is never available on a day the salon is closed, even with hours entered', () => {
    expect(availableHours('2030-01-13', schedule(), openingHours)).toBeNull()
    expect(availableHours('2030-01-13', schedule([{ date: '2030-01-13', start_time: '10:00', end_time: '14:00' }]), openingHours)).toBeNull()
  })

  it('is not available on a day without weekly hours', () => {
    expect(availableHours('2030-01-08', schedule(), openingHours)).toBeNull()
  })

  it('takes a day off from an override over the weekly hours', () => {
    expect(availableHours('2030-01-07', schedule([{ date: '2030-01-07', start_time: null, end_time: null }]), openingHours)).toBeNull()
  })

  it('takes other hours from an override, cut to the opening hours', () => {
    const overrides = [{ date: '2030-01-08', start_time: '07:00', end_time: '12:00' }]
    expect(availableHours('2030-01-08', schedule(overrides), openingHours)).toEqual({ start_time: '10:00', end_time: '12:00' })
    // The override applies only to its own date.
    expect(availableHours('2030-01-15', schedule(overrides), openingHours)).toBeNull()
  })

  it('is not available when the hours lie wholly outside the opening hours', () => {
    const overrides = [{ date: '2030-01-07', start_time: '20:00', end_time: '22:00' }]
    expect(availableHours('2030-01-07', schedule(overrides), openingHours)).toBeNull()
  })
})

describe('ownHours', () => {
  it('takes an override over the weekly hours and ignores the opening hours', () => {
    const overrides = [{ date: '2030-01-07', start_time: '07:00', end_time: '12:00' }, { date: '2030-01-12', start_time: null, end_time: null }]
    expect(ownHours('2030-01-07', schedule(overrides))).toEqual({ start_time: '07:00', end_time: '12:00' })
    expect(ownHours('2030-01-12', schedule(overrides))).toBeNull()
    expect(ownHours('2030-01-13', schedule(overrides))).toEqual({ start_time: '10:00', end_time: '14:00' })
  })
})

describe('freeSlots', () => {
  const hours = { start_time: '10:00', end_time: '12:00' }

  it('offers every 15-minute start where the whole visit fits before the end', () => {
    expect(freeSlots(hours, 45, 10)).toEqual(['10:00', '10:15', '10:30', '10:45', '11:00', '11:15'])
  })

  it('offers the last start that ends exactly at closing, and nothing longer than the day', () => {
    expect(freeSlots(hours, 120, 10)).toEqual(['10:00'])
    expect(freeSlots(hours, 125, 10)).toEqual([])
  })

  it('has nothing on a day off', () => {
    expect(freeSlots(null, 30, 10)).toEqual([])
  })

  it('follows the length of the break, down to none', () => {
    const busy = [{ from: toMinutes('10:45'), to: toMinutes('11:00') }]
    expect(freeSlots(hours, 30, 0, busy)).toEqual(['10:00', '10:15', '11:00', '11:15', '11:30'])
    expect(freeSlots(hours, 30, 20, busy)).toEqual(['11:30'])
  })

  it('leaves 10 minutes before and after a busy range', () => {
    const busy = [{ from: toMinutes('10:40'), to: toMinutes('11:05') }]
    expect(freeSlots(hours, 30, 10, busy)).toEqual(['10:00', '11:15', '11:30'])
    expect(freeSlots(hours, 35, 10, busy)).toEqual(['11:15'])
    expect(freeSlots(hours, 30, 10, [{ from: toMinutes('10:40'), to: toMinutes('11:06') }])).toEqual(['10:00', '11:30'])
  })

  it('drops starts before the earliest minute', () => {
    expect(freeSlots(hours, 30, 10, [], toMinutes('10:15'))).toEqual(['10:15', '10:30', '10:45', '11:00', '11:15', '11:30'])
    expect(freeSlots(hours, 30, 10, [], toMinutes('10:16'))).toEqual(['10:30', '10:45', '11:00', '11:15', '11:30'])
  })

  it('counts the grid from the start of the hours', () => {
    expect(freeSlots({ start_time: '09:10', end_time: '10:00' }, 30, 10)).toEqual(['09:10', '09:25'])
  })
})

describe('isVisitBreak', () => {
  it('accepts 0 to 60 minutes in steps of 5', () => {
    expect([0, 5, 60].every(isVisitBreak)).toBe(true)
    expect([-5, 7, 65, 7.5, '10', null, undefined].some(isVisitBreak)).toBe(false)
  })
})

describe('salonMinutes', () => {
  it('counts the minutes since midnight in the salon, whatever the time zone of the machine', () => {
    expect(salonMinutes(new Date('2030-01-07T09:05:00Z'))).toBe(toMinutes('10:05'))
    expect(salonMinutes(new Date('2030-07-07T22:30:00Z'))).toBe(toMinutes('00:30'))
  })
})

describe('isOnSalonClock', () => {
  it('skips the hour lost when the clocks go forward, on that date only', () => {
    const times = ['01:59', '02:00', '02:59', '03:00']
    expect(times.filter(time => isOnSalonClock('2030-03-31', time))).toEqual(['01:59', '03:00'])
    for (const date of ['2030-03-30', '2030-07-07', '2030-10-27']) {
      expect(times.filter(time => isOnSalonClock(date, time))).toEqual(times)
    }
  })
})

describe('bookingCutoff', () => {
  // Starts a visit may take on `date`, from a grid that covers the whole day.
  function startsOn(date: string, now: string) {
    return freeSlots({ start_time: '00:00', end_time: '23:59' }, 15, 10, [], earliestStart(date, bookingCutoff(new Date(now))))
  }

  it('keeps a start exactly 30 minutes away, but not one 29 minutes and some seconds away', () => {
    // 10:00 in the salon.
    expect(startsOn('2030-01-07', '2030-01-07T09:00:00Z')[0]).toBe('10:30')
    expect(startsOn('2030-01-07', '2030-01-07T09:00:59Z')[0]).toBe('10:45')
  })

  it('carries the lead time past midnight', () => {
    // 23:45 in the salon: nothing is left today, and tomorrow starts at 00:15.
    expect(startsOn('2030-01-07', '2030-01-07T22:45:00Z')).toEqual([])
    expect(startsOn('2030-01-08', '2030-01-07T22:45:00Z')[0]).toBe('00:15')
    expect(startsOn('2030-01-09', '2030-01-07T22:45:00Z')[0]).toBe('00:00')
  })

  it('counts real minutes when the clocks go forward', () => {
    // 01:45 CET on 31 March 2030; at 02:00 the clocks jump to 03:00, so 30 minutes later it is 03:15.
    expect(bookingCutoff(new Date('2030-03-31T00:45:00Z'))).toEqual({ date: '2030-03-31', minutes: toMinutes('03:15') })
  })

  it('leaves past dates no starts', () => {
    expect(startsOn('2030-01-06', '2030-01-07T09:00:00Z')).toEqual([])
  })
})

describe('addDays', () => {
  it('moves across months, years and the DST change', () => {
    expect(addDays('2030-01-30', 3)).toBe('2030-02-02')
    expect(addDays('2030-12-31', 1)).toBe('2031-01-01')
    expect(addDays('2030-03-30', 1)).toBe('2030-03-31')
  })
})
