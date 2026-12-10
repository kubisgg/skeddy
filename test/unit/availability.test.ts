import { describe, expect, it } from 'vitest'
import { availableHours, freeSlots, ownHours, salonMinutes, toMinutes, type Schedule } from '../../shared/utils/availability.ts'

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
    expect(freeSlots(hours, 45)).toEqual(['10:00', '10:15', '10:30', '10:45', '11:00', '11:15'])
  })

  it('offers the last start that ends exactly at closing, and nothing longer than the day', () => {
    expect(freeSlots(hours, 120)).toEqual(['10:00'])
    expect(freeSlots(hours, 125)).toEqual([])
  })

  it('has nothing on a day off', () => {
    expect(freeSlots(null, 30)).toEqual([])
  })

  it('skips starts that would overlap a busy range, but allows touching it', () => {
    expect(freeSlots(hours, 30, [{ start_time: '10:30', end_time: '11:00' }])).toEqual(['10:00', '11:00', '11:15', '11:30'])
  })

  it('drops starts before the earliest minute', () => {
    expect(freeSlots(hours, 30, [], toMinutes('10:15'))).toEqual(['10:15', '10:30', '10:45', '11:00', '11:15', '11:30'])
    expect(freeSlots(hours, 30, [], toMinutes('10:16'))).toEqual(['10:30', '10:45', '11:00', '11:15', '11:30'])
  })

  it('counts the grid from the start of the hours', () => {
    expect(freeSlots({ start_time: '09:10', end_time: '10:00' }, 30)).toEqual(['09:10', '09:25'])
  })
})

describe('salonMinutes', () => {
  it('counts the minutes since midnight in the salon, whatever the time zone of the machine', () => {
    expect(salonMinutes(new Date('2030-01-07T09:05:00Z'))).toBe(toMinutes('10:05'))
    expect(salonMinutes(new Date('2030-07-07T22:30:00Z'))).toBe(toMinutes('00:30'))
  })
})
