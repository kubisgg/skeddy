import type { Permission } from '../shared/utils/permissions.ts'

export const seedCategories = ['Beard', 'Coloring', 'Hair'] as const

type SeedCategory = typeof seedCategories[number]

interface SeedStaff {
  email: string
  name: string
  last_name: string
  role: 'admin' | 'user'
  permissions: Permission[]
  profile: {
    details: { job_title: string, rating_average: number, rating_count: number, active: boolean }
    categories: SeedCategory[]
    // weekday: 0 is Monday.
    hours: { weekday: number, start_time: string, end_time: string }[]
    overrides: { in_days: number, start_time: string | null, end_time: string | null }[]
  }
}

function week(weekdays: number[], start_time: string, end_time: string) {
  return weekdays.map(weekday => ({ weekday, start_time, end_time }))
}

// Matches the hours the public page showed before they moved to the database. Sunday is closed.
export const seedOpeningHours = [...week([0, 1, 2, 3, 4], '10:00', '20:00'), ...week([5], '09:00', '16:00')]

export const seedStaff: SeedStaff[] = [
  {
    email: 'admin@skeddy.local',
    name: 'Sam',
    last_name: 'Carter',
    role: 'admin',
    permissions: [],
    profile: {
      details: { job_title: 'Owner, barber', rating_average: 4.9, rating_count: 214, active: true },
      categories: ['Hair', 'Beard'],
      hours: [...week([0, 1, 2, 3, 4], '10:00', '18:00'), ...week([5], '09:00', '14:00')],
      overrides: [{ in_days: 6, start_time: null, end_time: null }]
    }
  },
  {
    email: 'oliver@skeddy.local',
    name: 'Oliver',
    last_name: 'Bennett',
    role: 'user',
    permissions: ['bookings', 'schedules'],
    profile: {
      details: { job_title: 'Senior barber', rating_average: 4.7, rating_count: 156, active: true },
      categories: ['Hair', 'Beard'],
      hours: week([1, 2, 3, 4, 5], '12:00', '20:00'),
      overrides: [{ in_days: 2, start_time: null, end_time: null }, { in_days: 9, start_time: '10:00', end_time: '14:00' }]
    }
  },
  {
    email: 'maya@skeddy.local',
    name: 'Maya',
    last_name: 'Collins',
    role: 'user',
    permissions: ['services'],
    profile: {
      details: { job_title: 'Colorist', rating_average: 4.8, rating_count: 98, active: true },
      categories: ['Hair', 'Coloring'],
      hours: [...week([0, 2, 4], '10:00', '20:00'), ...week([5], '09:00', '16:00')],
      overrides: [{ in_days: 4, start_time: '12:00', end_time: '16:00' }]
    }
  },
  {
    email: 'leo@skeddy.local',
    name: 'Leo',
    last_name: 'Hart',
    role: 'user',
    permissions: [],
    profile: {
      details: { job_title: 'Junior barber', rating_average: 4.3, rating_count: 58, active: true },
      categories: ['Hair'],
      // Sunday falls on a closed day, so the panel warns about it and the public calendar leaves it out.
      hours: [...week([1, 3, 5], '10:00', '18:00'), ...week([6], '10:00', '14:00')],
      overrides: []
    }
  },
  {
    email: 'ivy@skeddy.local',
    name: 'Ivy',
    last_name: 'Brooks',
    role: 'user',
    permissions: [],
    profile: {
      details: { job_title: 'Barber', rating_average: 4.5, rating_count: 40, active: false },
      categories: ['Beard'],
      hours: week([0, 1, 2], '10:00', '18:00'),
      overrides: []
    }
  }
]

interface SeedService {
  name: string
  category: SeedCategory
  price: number
  duration_minutes: number
  active: boolean
}

export const seedServices: SeedService[] = [
  { name: "Men's haircut", category: 'Hair', price: 80, duration_minutes: 45, active: true },
  { name: 'Skin fade', category: 'Hair', price: 90, duration_minutes: 50, active: true },
  { name: 'Clipper cut', category: 'Hair', price: 60, duration_minutes: 30, active: true },
  { name: 'Long hair cut', category: 'Hair', price: 100, duration_minutes: 60, active: true },
  { name: 'Beard trim', category: 'Beard', price: 60, duration_minutes: 30, active: true },
  { name: 'Hot towel shave', category: 'Beard', price: 70, duration_minutes: 40, active: true },
  { name: 'Haircut and beard', category: 'Hair', price: 130, duration_minutes: 75, active: true },
  { name: 'Beard coloring', category: 'Coloring', price: 70, duration_minutes: 30, active: false },
  { name: "Kids' haircut (under 12)", category: 'Hair', price: 50, duration_minutes: 30, active: true },
  { name: 'Grey blending', category: 'Coloring', price: 80, duration_minutes: 30, active: true }
]
