import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EmployeeAvailability from '~/components/EmployeeAvailability.vue'
import EmployeeList from '~/components/EmployeeList.vue'
import SalonDetails from '~/components/SalonDetails.vue'
import SalonGallery from '~/components/SalonGallery.vue'
import ServiceList from '~/components/ServiceList.vue'
import StarRating from '~/components/StarRating.vue'
import { useSalonOffer } from '~/composables/useSalonOffer'
import salonData from '~/data/salon.json'
import type { PublicEmployee } from '~~/server/utils/employees'
import type { PublicService } from '~~/server/utils/services'

const { salon } = useSalonOffer()

// weekday 0 is Monday: Tuesday, Thursday and Saturday, like a part-time barber.
const marek: PublicEmployee = {
  id: 'marek',
  name: 'Marek',
  last_name: 'Zieliński',
  job_title: 'Barber',
  rating_average: 4.3,
  rating_count: 58,
  categories: ['Beard', 'Hair'],
  work_hours: [
    { weekday: 1, start_time: '10:00', end_time: '20:00' },
    { weekday: 3, start_time: '10:00', end_time: '20:00' },
    { weekday: 5, start_time: '09:00', end_time: '16:00' }
  ],
  schedule_overrides: []
}
// Monday to Friday 10–20, Saturday 9–16, Sunday closed.
const openingHours = [
  ...[0, 1, 2, 3, 4].map(weekday => ({ weekday, start_time: '10:00', end_time: '20:00' })),
  { weekday: 5, start_time: '09:00', end_time: '16:00' }
]
const ola: PublicEmployee = { ...marek, id: 'ola', name: 'Ola', last_name: 'Wiśniewska', categories: ['Coloring'] }

afterEach(() => {
  vi.useRealTimers()
})

describe('useSalonOffer', () => {
  it('returns the salon details, which no longer hold services or employees', () => {
    expect(salonData).not.toHaveProperty('services')
    expect(salonData).not.toHaveProperty('employees')
    expect(salon).toMatchObject({ name: 'Barber Odra', address: { city: 'Wrocław' } })
  })
})

describe('ServiceList', () => {
  const list: PublicService[] = [
    { id: 1, name: 'Golenie brzytwą', category: 'Beard', price: 70, duration_minutes: 40 },
    { id: 2, name: 'Strzyżenie męskie', category: 'Hair', price: 80, duration_minutes: 75 },
    { id: 3, name: 'Strzyżenie dziecięce', category: 'Hair', price: 50, duration_minutes: 30 }
  ]

  function names(wrapper: { findAll: (selector: 'h3') => { text: () => string }[] }) {
    return wrapper.findAll('h3').map(heading => heading.text())
  }

  it('lists services with price and duration', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { employees: [], services: list } })
    expect(names(wrapper)).toEqual(['Golenie brzytwą', 'Strzyżenie męskie', 'Strzyżenie dziecięce'])
    expect(wrapper.text().replace(/\s/g, ' ')).toContain('1 godz. 15 min')
    expect(wrapper.text().replace(/\s/g, ' ')).toContain('80 zł')
    expect(wrapper.text()).toContain('3 usługi')
  })

  it('filters by name ignoring case and Polish characters', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { employees: [], services: list } })
    await wrapper.get('input[type="search"]').setValue('  STRZYZENIE ')
    expect(names(wrapper)).toEqual(['Strzyżenie męskie', 'Strzyżenie dziecięce'])
    await wrapper.get('input[type="search"]').setValue('brzytwa')
    expect(names(wrapper)).toEqual(['Golenie brzytwą'])
    expect(wrapper.text()).toContain('1 usługa')
  })

  it('shows an empty state that clears the search', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { employees: [], services: list } })
    await wrapper.get('input[type="search"]').setValue(' koloryzacja ')
    expect(wrapper.text()).toContain('0 usług')
    expect(wrapper.text()).toContain('Żadna usługa nie pasuje do „koloryzacja”.')

    await wrapper.findAll('button').find(button => button.text() === 'Wyczyść wyszukiwanie')!.trigger('click')
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('')
    expect(names(wrapper)).toHaveLength(3)
  })

  it('says when the salon has no services yet, without a search box', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { employees: [], services: [] } })
    expect(wrapper.text()).toContain('Ten salon nie ma jeszcze dodanych usług.')
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
  })

  it('says when the services could not be loaded', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { employees: [], services: [], error: true } })
    expect(wrapper.get('[role="alert"]').text()).toBe('Nie udało się wczytać usług. Odśwież stronę.')
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
  })

  it.each([
    [1, 'usługa'], [2, 'usługi'], [4, 'usługi'], [5, 'usług'], [11, 'usług'], [12, 'usług'],
    [14, 'usług'], [21, 'usług'], [22, 'usługi'], [112, 'usług'], [124, 'usługi']
  ])('uses the right plural for %d', async (count, word) => {
    const many = Array.from({ length: count }, (_, index) => ({ id: index, name: `Usługa ${index}`, category: 'Hair', price: 10, duration_minutes: 10 }))
    const wrapper = await mountSuspended(ServiceList, { props: { employees: [], services: many } })
    expect(wrapper.get('[aria-live="polite"]').text()).toBe(`${count} ${word}`)
  })
})

describe('StarRating', () => {
  it.each([[4.5, '90%'], [0, '0%'], [7, '100%'], [-1, '0%']])('fills %d stars as %s', async (average, width) => {
    const wrapper = await mountSuspended(StarRating, { props: { average, count: 3 } })
    expect(wrapper.get('[style]').attributes('style')).toContain(`width: ${width}`)
  })

  it('labels the rating in Polish', async () => {
    const wrapper = await mountSuspended(StarRating, { props: { average: 4.5, count: 12 } })
    expect(wrapper.get('p').attributes('aria-label')).toBe('Ocena 4,5 na 5, na podstawie 12 opinii')
    expect(wrapper.text()).toBe('(4,5)')
  })
})

describe('SalonGallery', () => {
  it('shows at most four photos and loads only the first eagerly', async () => {
    const photos = Array.from({ length: 5 }, (_, index) => ({ src: `/p${index}.jpg`, alt: `Zdjęcie ${index}` }))
    const wrapper = await mountSuspended(SalonGallery, { props: { photos } })
    const images = wrapper.findAll('img')
    expect(images.map(image => image.attributes('src'))).toEqual(['/p0.jpg', '/p1.jpg', '/p2.jpg', '/p3.jpg'])
    expect(images.map(image => image.attributes('loading'))).toEqual(['eager', 'lazy', 'lazy', 'lazy'])
    expect(images[0]!.attributes('fetchpriority')).toBe('high')
    expect(images[1]!.attributes('fetchpriority')).toBeUndefined()
  })
})

describe('SalonDetails', () => {
  it('highlights today in the salon time zone and updates it', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    // 23:30 UTC on Sunday is already Monday in Warsaw.
    vi.setSystemTime(new Date('2026-12-06T23:30:00Z'))
    const wrapper = await mountSuspended(SalonDetails, { props: { salon, openingHours } })
    const today = () => wrapper.findAll('dl > div').findIndex(row => row.text().includes('dziś'))
    expect(today()).toBe(0)
    expect(wrapper.findAll('dd').map(hours => hours.text())).toEqual([
      '10:00 – 20:00', '10:00 – 20:00', '10:00 – 20:00', '10:00 – 20:00', '10:00 – 20:00', '09:00 – 16:00', 'Zamknięte'
    ])

    vi.setSystemTime(new Date('2026-12-07T23:30:00Z'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(today()).toBe(1)

    wrapper.unmount()
    vi.setSystemTime(new Date('2026-12-08T23:30:00Z'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('says when the opening hours could not be loaded', async () => {
    const wrapper = await mountSuspended(SalonDetails, { props: { salon, openingHours: [], openingHoursError: true } })
    expect(wrapper.get('[role="alert"]').text()).toBe('Nie udało się wczytać godzin otwarcia. Odśwież stronę.')
    expect(wrapper.find('dl').exists()).toBe(false)
  })
})

describe('EmployeeList', () => {
  it('lists employees with their title, rating and categories', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees: [marek, ola], openingHours } })
    expect(wrapper.findAll('h3').map(heading => heading.text())).toEqual(['Marek Zieliński', 'Ola Wiśniewska'])
    expect(wrapper.text()).toContain('Barber')
    expect(wrapper.get('[aria-label^="Ocena"]').attributes('aria-label')).toBe('Ocena 4,3 na 5, na podstawie 58 opinii')
    expect(wrapper.get('ul[aria-label="Kategorie"]').text()).toContain('Beard')
  })

  it('hides the category list for an employee without categories', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees: [{ ...marek, categories: [] }], openingHours } })
    expect(wrapper.find('ul[aria-label="Kategorie"]').exists()).toBe(false)
  })

  it('has an empty state', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees: [], openingHours } })
    expect(wrapper.text()).toContain('Ten salon nie ma jeszcze dodanych pracowników.')
  })

  it('says when the employees or the opening hours they depend on could not be loaded', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees: [marek], openingHours: [], error: true } })
    expect(wrapper.get('[role="alert"]').text()).toBe('Nie udało się wczytać pracowników. Odśwież stronę.')
    expect(wrapper.find('h3').exists()).toBe(false)
  })
})

describe('EmployeeAvailability', () => {
  const mounted: { unmount: () => void }[] = []

  async function mountCalendar(employee: PublicEmployee) {
    const wrapper = await mountSuspended(EmployeeAvailability, { props: { employee, openingHours }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  async function openCalendar(now: string, employee = marek) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(now))
    const wrapper = await mountCalendar(employee)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    return wrapper
  }

  function days() {
    return [...document.body.querySelectorAll('[role="img"]')].map(day => day.getAttribute('aria-label'))
  }

  afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount())
  })

  it('computes nothing until opened', async () => {
    const wrapper = await mountCalendar(marek)
    expect(days()).toEqual([])
    const vm = wrapper.vm as unknown as { days: unknown[], leadingBlanks: number, rangeLabel: string, availableCount: number }
    expect([vm.days, vm.leadingBlanks, vm.rangeLabel, vm.availableCount]).toEqual([[], 0, '', 0])
  })

  it('shows 28 days from today in Warsaw with the weekly hours of the employee', async () => {
    // 00:30 on Tuesday 1 December in Warsaw is still Monday 30 November in UTC.
    await openCalendar('2026-11-30T23:30:00Z')
    const labels = days()
    expect(labels).toHaveLength(28)
    expect(labels[0]).toBe('wtorek, 1 grudnia: dostępny, 10:00 – 20:00')
    expect(labels[1]).toBe('środa, 2 grudnia: niedostępny')
    expect(labels[4]).toBe('sobota, 5 grudnia: dostępny, 09:00 – 16:00')
    expect(labels[27]).toBe('poniedziałek, 28 grudnia: niedostępny')
    expect(document.body.textContent).toContain('Marek Zieliński')
    expect(document.body.textContent).toContain('1 gru – 28 gru · dostępny 12 z 28 dni')
  })

  it('never shows a day the salon is closed as available, even with hours entered', async () => {
    await openCalendar('2026-12-01T10:00:00Z', {
      ...marek,
      work_hours: [...marek.work_hours, { weekday: 6, start_time: '10:00', end_time: '14:00' }],
      schedule_overrides: [{ date: '2026-12-13', start_time: '10:00', end_time: '14:00' }]
    })
    // 6 and 13 December are Sundays: one from the weekly hours, one from an override.
    expect(days()[5]).toBe('niedziela, 6 grudnia: niedostępny')
    expect(days()[12]).toBe('niedziela, 13 grudnia: niedostępny')
  })

  it('lets schedule overrides replace the weekly hours, within the opening hours', async () => {
    await openCalendar('2026-12-01T10:00:00Z', {
      ...marek,
      schedule_overrides: [
        { date: '2026-12-01', start_time: null, end_time: null },
        { date: '2026-12-02', start_time: '12:00', end_time: '16:00' },
        { date: '2026-12-03', start_time: '08:00', end_time: '12:00' }
      ]
    })
    expect(days().slice(0, 3)).toEqual([
      'wtorek, 1 grudnia: niedostępny',
      'środa, 2 grudnia: dostępny, 12:00 – 16:00',
      'czwartek, 3 grudnia: dostępny, 10:00 – 12:00'
    ])
  })

  it('treats an employee without hours as unavailable', async () => {
    await openCalendar('2026-12-01T10:00:00Z', { ...marek, work_hours: [] })
    expect(document.body.textContent).toContain('dostępny 0 z 28 dni')
  })

  it('starts the grid on the right weekday', async () => {
    await openCalendar('2026-12-01T10:00:00Z')
    const grid = document.body.querySelector('.grid-cols-7')!
    // 7 weekday names, then one blank for Monday before Tuesday the 1st.
    expect(grid.children[7]!.textContent).toBe('')
    expect(grid.children[8]!.getAttribute('aria-label')).toMatch(/^wtorek, 1 grudnia/)
  })
})
