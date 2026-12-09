import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EmployeeAvailability from '~/components/EmployeeAvailability.vue'
import EmployeeList from '~/components/EmployeeList.vue'
import SalonDetails from '~/components/SalonDetails.vue'
import SalonGallery from '~/components/SalonGallery.vue'
import ServiceList from '~/components/ServiceList.vue'
import StarRating from '~/components/StarRating.vue'
import type { Employee, Service } from '~/composables/useSalonOffer'
import { useSalonOffer } from '~/composables/useSalonOffer'
import salonData from '~/data/salon.json'

const { salon, services, employees } = useSalonOffer()

afterEach(() => {
  vi.useRealTimers()
})

describe('useSalonOffer', () => {
  it('returns only active services and employees', () => {
    const inactive = salonData.services.filter(service => !service.active).map(service => service.id)
    expect(inactive).toEqual(['beard-coloring'])
    expect(services.map(service => service.id)).not.toContain('beard-coloring')
    expect(services).toHaveLength(salonData.services.length - 1)
    expect(employees.every(employee => employee.active)).toBe(true)
  })

  it('keeps the remaining salon details', () => {
    expect(salon).not.toHaveProperty('services')
    expect(salon).not.toHaveProperty('employees')
    expect(salon).toMatchObject({ name: 'Barber Odra', address: { city: 'Wrocław' } })
  })
})

describe('ServiceList', () => {
  const list: Service[] = [
    { id: 'a', name: 'Golenie brzytwą', price: 70, durationMinutes: 40, active: true },
    { id: 'b', name: 'Strzyżenie męskie', price: 80, durationMinutes: 75, active: true },
    { id: 'c', name: 'Strzyżenie dziecięce', price: 50, durationMinutes: 30, active: true }
  ]

  function names(wrapper: { findAll: (selector: 'h3') => { text: () => string }[] }) {
    return wrapper.findAll('h3').map(heading => heading.text())
  }

  it('lists services with price and duration', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { services: list } })
    expect(names(wrapper)).toEqual(['Golenie brzytwą', 'Strzyżenie męskie', 'Strzyżenie dziecięce'])
    expect(wrapper.text().replace(/\s/g, ' ')).toContain('1 godz. 15 min')
    expect(wrapper.text().replace(/\s/g, ' ')).toContain('80 zł')
    expect(wrapper.text()).toContain('3 usługi')
  })

  it('filters by name ignoring case and Polish characters', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { services: list } })
    await wrapper.get('input[type="search"]').setValue('  STRZYZENIE ')
    expect(names(wrapper)).toEqual(['Strzyżenie męskie', 'Strzyżenie dziecięce'])
    await wrapper.get('input[type="search"]').setValue('brzytwa')
    expect(names(wrapper)).toEqual(['Golenie brzytwą'])
    expect(wrapper.text()).toContain('1 usługa')
  })

  it('shows an empty state that clears the search', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { services: list } })
    await wrapper.get('input[type="search"]').setValue(' koloryzacja ')
    expect(wrapper.text()).toContain('0 usług')
    expect(wrapper.text()).toContain('Żadna usługa nie pasuje do „koloryzacja”.')

    await wrapper.findAll('button').find(button => button.text() === 'Wyczyść wyszukiwanie')!.trigger('click')
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('')
    expect(names(wrapper)).toHaveLength(3)
  })

  it.each([
    [1, 'usługa'], [2, 'usługi'], [4, 'usługi'], [5, 'usług'], [11, 'usług'], [12, 'usług'],
    [14, 'usług'], [21, 'usług'], [22, 'usługi'], [112, 'usług'], [124, 'usługi']
  ])('uses the right plural for %d', async (count, word) => {
    const many = Array.from({ length: count }, (_, index) => ({ id: `s${index}`, name: `Usługa ${index}`, price: 10, durationMinutes: 10, active: true }))
    const wrapper = await mountSuspended(ServiceList, { props: { services: many } })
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
    const wrapper = await mountSuspended(SalonDetails, { props: { salon } })
    const today = () => wrapper.findAll('dl > div').findIndex(row => row.text().includes('dziś'))
    expect(today()).toBe(0)
    expect(wrapper.text()).toContain('Zamknięte')

    vi.setSystemTime(new Date('2026-12-07T23:30:00Z'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(today()).toBe(1)

    wrapper.unmount()
    vi.setSystemTime(new Date('2026-12-08T23:30:00Z'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('EmployeeList', () => {
  it('lists employees with their categories', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees, openingHours: salon.openingHours } })
    expect(wrapper.findAll('h3').map(heading => heading.text())).toEqual(['Kuba Nowak', 'Ola Wiśniewska', 'Marek Zieliński'])
    expect(wrapper.get('ul[aria-label="Kategorie"]').text()).toContain('Broda')
  })

  it('hides the category list for an employee without categories', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees: [{ ...employees[0]!, categories: [] }], openingHours: salon.openingHours } })
    expect(wrapper.find('ul[aria-label="Kategorie"]').exists()).toBe(false)
  })

  it('has an empty state', async () => {
    const wrapper = await mountSuspended(EmployeeList, { props: { employees: [], openingHours: salon.openingHours } })
    expect(wrapper.text()).toContain('Ten salon nie ma jeszcze dodanych pracowników.')
  })
})

describe('EmployeeAvailability', () => {
  const marek = employees.find(employee => employee.id === 'marek-zielinski') as Employee
  const mounted: { unmount: () => void }[] = []

  async function mountCalendar(employee: Employee, openingHours = salon.openingHours) {
    const wrapper = await mountSuspended(EmployeeAvailability, { props: { employee, openingHours }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  async function openCalendar(now: string, employee = marek, openingHours = salon.openingHours) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(now))
    const wrapper = await mountCalendar(employee, openingHours)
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

  it('treats a day without opening hours as unavailable', async () => {
    // Only Monday has an entry, so Marek's Tuesdays, Thursdays and Saturdays have no hours.
    await openCalendar('2026-12-01T10:00:00Z', marek, salon.openingHours.slice(0, 1))
    expect(days()[0]).toBe('wtorek, 1 grudnia: niedostępny')
    expect(document.body.textContent).toContain('dostępny 0 z 28 dni')
  })

  it('shows 28 days from today in Warsaw with the employee work days', async () => {
    // 00:30 on Tuesday 1 December in Warsaw is still Monday 30 November in UTC.
    await openCalendar('2026-11-30T23:30:00Z')
    const labels = days()
    expect(labels).toHaveLength(28)
    expect(labels[0]).toBe('wtorek, 1 grudnia: dostępny, 10:00–20:00')
    expect(labels[1]).toBe('środa, 2 grudnia: niedostępny')
    expect(labels[4]).toBe('sobota, 5 grudnia: dostępny, 09:00–16:00')
    expect(labels[27]).toBe('poniedziałek, 28 grudnia: niedostępny')
    expect(document.body.textContent).toContain('1 gru – 28 gru · dostępny 12 z 28 dni')
  })

  it('starts the grid on the right weekday', async () => {
    await openCalendar('2026-12-01T10:00:00Z')
    const grid = document.body.querySelector('.grid-cols-7')!
    // 7 weekday names, then one blank for Monday before Tuesday the 1st.
    expect(grid.children[7]!.textContent).toBe('')
    expect(grid.children[8]!.getAttribute('aria-label')).toMatch(/^wtorek, 1 grudnia/)
  })

  it('treats a Sunday as closed even for an employee who works every day', async () => {
    await openCalendar('2026-12-06T10:00:00Z', { ...marek, workDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] })
    expect(days()[0]).toBe('niedziela, 6 grudnia: niedostępny')
    const grid = document.body.querySelector('.grid-cols-7')!
    expect([...grid.children].slice(7, 13).every(cell => cell.textContent === '')).toBe(true)
  })
})
