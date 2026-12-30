import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ServiceAvailability from '~/components/ServiceAvailability.vue'
import ServiceList from '~/components/ServiceList.vue'
import type { PublicEmployee } from '~~/server/utils/employees'
import type { PublicService } from '~~/server/utils/services'

const { api } = vi.hoisted(() => ({ api: { availability: vi.fn() } }))

registerEndpoint('/api/availability', (event) => {
  const query = new URL((event as unknown as { path: string }).path, 'http://localhost').searchParams
  return api.availability(Object.fromEntries(query))
})

const haircut: PublicService = { id: 1, name: 'Strzyżenie męskie', category: 'Hair', price: 80, duration_minutes: 45 }
const base: Omit<PublicEmployee, 'id' | 'name' | 'categories'> = { last_name: 'Nowak', job_title: 'Barber', rating_average: 4, rating_count: 1, work_hours: [], schedule_overrides: [] }
const ola: PublicEmployee = { ...base, id: 'ola', name: 'Ola', categories: ['Hair'] }
const ewa: PublicEmployee = { ...base, id: 'ewa', name: 'Ewa', categories: ['Hair', 'Coloring'] }
const kim: PublicEmployee = { ...base, id: 'kim', name: 'Kim', categories: ['Coloring'] }

// 2030-01-07 is a Monday.
function availability(employeeId: string, days: [string, string[]][]) {
  return { service: { id: 1, name: haircut.name, duration_minutes: 45 }, employee: { id: employeeId, name: 'Ola', last_name: 'Nowak' }, days: days.map(([date, slots]) => ({ date, slots })) }
}

const olaWeek = availability('ola', [['2030-01-07', []], ['2030-01-08', ['10:00', '10:15']], ['2030-01-09', ['12:00']], ['2030-01-10', []]])

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  api.availability.mockReset().mockImplementation(() => olaWeek)
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 50))
  await flushPromises()
}

async function mountDialog(props: { employees: PublicEmployee[], employeesError?: boolean }) {
  const wrapper = await mountSuspended(ServiceAvailability, { props: { open: true, service: haircut, ...props }, attachTo: document.body })
  mounted.push(wrapper)
  await settle()
  return wrapper
}

function text() {
  return document.body.textContent ?? ''
}

function slotButtons() {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Wolne godziny"] button')]
}

function nextMonthButton() {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(button => /^(Next month|Następny miesiąc)$/.test(button.getAttribute('aria-label') ?? ''))!
}

async function chooseEmployee(name: string) {
  document.body.querySelector<HTMLButtonElement>('[role="dialog"] button[role="combobox"]')!.click()
  await settle()
  ;[...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.trim() === name)!
    .dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }))
  await settle()
}

describe('ServiceAvailability', () => {
  it('loads the only employee who performs the service and opens their first free day', async () => {
    await mountDialog({ employees: [ola, kim] })
    expect(api.availability).toHaveBeenCalledWith({ service_id: '1', employee_id: 'ola' })
    expect(text()).toContain('Umów: Strzyżenie męskie')
    expect(text()).toContain('Wolne godziny: wt., 8 stycznia')
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['10:00', '10:15'])
  })

  it('marks days without free times as unavailable in the calendar', async () => {
    await mountDialog({ employees: [ola] })
    const cell = (date: string) => document.body.querySelector(`[data-value="${date}"]`)!
    expect(cell('2030-01-07').hasAttribute('data-unavailable')).toBe(true)
    expect(cell('2030-01-09').hasAttribute('data-unavailable')).toBe(false)
  })

  it('shows the times of another day and confirms the chosen time', async () => {
    await mountDialog({ employees: [ola] })
    document.body.querySelector<HTMLElement>('[data-value="2030-01-09"]')!.click()
    await settle()
    expect(text()).toContain('Wolne godziny: śr., 9 stycznia')
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['12:00'])

    slotButtons()[0]!.click()
    await settle()
    expect(slotButtons()[0]!.getAttribute('aria-pressed')).toBe('true')
    expect(text()).toContain('Wybrany termin: śr., 9 stycznia, 12:00')
  })

  it('keeps the day and the chosen time when the day is clicked again', async () => {
    await mountDialog({ employees: [ola] })
    slotButtons()[0]!.click()
    await settle()
    document.body.querySelector<HTMLElement>('[data-value="2030-01-08"]')!.click()
    await settle()
    expect(text()).toContain('Wolne godziny: wt., 8 stycznia')
    expect(slotButtons()).toHaveLength(2)
    expect(text()).toContain('Wybrany termin: wt., 8 stycznia, 10:00')
  })

  it('stops offering times that become too close or pass while the dialog stays open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    try {
      // 9:20 in the salon on Tuesday 8 January 2030.
      vi.setSystemTime(new Date('2030-01-08T08:20:00Z'))
      api.availability.mockImplementation(() => availability('ola', [['2030-01-08', ['10:00', '10:15', '10:30']], ['2030-01-09', ['12:00']]]))
      await mountDialog({ employees: [ola] })
      expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['10:00', '10:15', '10:30'])
      slotButtons()[0]!.click()
      await settle()

      // At 10:00 only starts from 10:30 are far enough ahead, and the chosen 10:00 is dropped.
      vi.advanceTimersByTime(40 * 60_000)
      await settle()
      expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['10:30'])
      expect(text()).not.toContain('Wybrany termin')

      // A day later the 8th has passed and no longer counts as free.
      vi.advanceTimersByTime(24 * 60 * 60_000)
      await settle()
      expect(slotButtons()).toHaveLength(0)
      expect(text()).toContain('Tego dnia nie ma już wolnych godzin.')
      expect(document.body.querySelector('[data-value="2030-01-08"]')!.hasAttribute('data-unavailable')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says there are no free times once the last ones pass while the dialog stays open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    try {
      // 9:20 in the salon on Tuesday 8 January 2030.
      vi.setSystemTime(new Date('2030-01-08T08:20:00Z'))
      api.availability.mockImplementation(() => availability('ola', [['2030-01-08', ['10:00', '10:15']], ['2030-01-09', []]]))
      await mountDialog({ employees: [ola] })
      expect(slotButtons()).toHaveLength(2)

      vi.advanceTimersByTime(30 * 60_000)
      await settle()
      expect(text()).toContain('Brak wolnych terminów')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops the clock while the dialog is closed and reads it again when it opens', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    try {
      vi.setSystemTime(new Date('2030-01-08T08:20:00Z'))
      api.availability.mockImplementation(() => availability('ola', [['2030-01-08', ['10:00', '10:15']], ['2030-01-09', ['12:00']]]))
      const wrapper = await mountDialog({ employees: [ola] })
      await wrapper.setProps({ open: false })
      await settle()
      expect(vi.getTimerCount()).toBe(0)

      // Reopened at 9:35, 10:00 is too close even though no tick has run since 9:20.
      vi.setSystemTime(new Date('2030-01-08T08:35:00Z'))
      await wrapper.setProps({ open: true })
      await settle()
      expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['10:15'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the previous calendar on screen while another employee loads', async () => {
    let answerEwa!: (value: unknown) => void
    api.availability.mockImplementation(({ employee_id }: { employee_id: string }) => employee_id === 'ola'
      ? olaWeek
      : new Promise((resolve) => {
          answerEwa = resolve
        }))
    await mountDialog({ employees: [ola, ewa] })
    await chooseEmployee('Ola Nowak')
    await chooseEmployee('Ewa Nowak')
    // Inert, so neither a click nor the keyboard can pick the previous employee's time.
    expect(document.body.querySelector('[aria-busy="true"] [inert]')).not.toBeNull()
    expect(slotButtons()).toHaveLength(2)
    // Screen readers skip the inert calendar, so the loading message stays for them, outside it.
    const status = document.body.querySelector('[aria-busy="true"] > [role="status"]')!
    expect(status.textContent?.trim()).toBe('Sprawdzamy wolne terminy…')
    expect(status.closest('[inert]')).toBeNull()

    answerEwa(availability('ewa', [['2030-01-07', ['15:00']]]))
    await settle()
    expect(document.body.querySelector('[aria-busy="true"]')).toBeNull()
    expect(document.body.querySelector('[inert]')).toBeNull()
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['15:00'])
  })

  it('opens the new employee\'s first free month even when the client paged the calendar away', async () => {
    const lateJanuary = (employeeId: string) => availability(employeeId, [['2030-01-30', ['10:00']], ['2030-01-31', []], ['2030-02-01', []], ['2030-02-02', ['11:00']]])
    api.availability.mockImplementation(({ employee_id }: { employee_id: string }) => lateJanuary(employee_id))
    await mountDialog({ employees: [ola, ewa] })
    await chooseEmployee('Ola Nowak')
    nextMonthButton().click()
    await settle()
    expect(text()).toContain('luty 2030')

    await chooseEmployee('Ewa Nowak')
    expect(text()).toContain('styczeń 2030')
    expect(text()).not.toContain('luty 2030')
    expect(text()).toContain('Wolne godziny: śr., 30 stycznia')
  })

  it('drops the previous employee\'s calendar when switching fails, and loads again on retry', async () => {
    let ewaDown = true
    let answerEwa!: (value: unknown) => void
    api.availability.mockImplementation(({ employee_id }: { employee_id: string }) => {
      if (employee_id === 'ola') return olaWeek
      if (ewaDown) throw createError({ statusCode: 500 })
      return new Promise((resolve) => {
        answerEwa = resolve
      })
    })
    await mountDialog({ employees: [ola, ewa] })
    await chooseEmployee('Ola Nowak')
    await chooseEmployee('Ewa Nowak')
    expect(text()).toContain('Nie udało się wczytać wolnych terminów.')
    expect(slotButtons()).toHaveLength(0)

    ewaDown = false
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(button => button.textContent?.trim() === 'Spróbuj ponownie')!.click()
    await settle()
    // Ola's times are gone, so the retry shows the plain loading message rather than a stale calendar.
    expect(text()).toContain('Sprawdzamy wolne terminy…')
    expect(slotButtons()).toHaveLength(0)

    answerEwa(availability('ewa', [['2030-01-07', ['15:00']]]))
    await settle()
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['15:00'])
  })

  it('asks for an employee when several perform the service, offering only them', async () => {
    await mountDialog({ employees: [ola, ewa, kim] })
    expect(api.availability).not.toHaveBeenCalled()
    expect(text()).toContain('Wybierz pracownika, aby zobaczyć wolne terminy.')

    document.body.querySelector<HTMLButtonElement>('[role="dialog"] button[role="combobox"]')!.click()
    await settle()
    expect([...document.body.querySelectorAll('[role="option"]')].map(option => option.textContent?.trim())).toEqual(['Ola Nowak', 'Ewa Nowak'])
  })

  it('shows only the times of the employee picked last, whatever order the answers arrive in', async () => {
    let answerOla!: (value: unknown) => void
    api.availability.mockImplementation(({ employee_id }: { employee_id: string }) => employee_id === 'ola'
      ? new Promise((resolve) => {
          answerOla = resolve
        })
      : availability('ewa', [['2030-01-07', ['15:00']]]))
    await mountDialog({ employees: [ola, ewa] })
    await chooseEmployee('Ola Nowak')
    await chooseEmployee('Ewa Nowak')
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['15:00'])

    answerOla(olaWeek)
    await settle()
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['15:00'])
  })

  it('says when the employee has no free times', async () => {
    api.availability.mockImplementation(() => availability('ola', [['2030-01-07', []], ['2030-01-08', []]]))
    await mountDialog({ employees: [ola] })
    expect(text()).toContain('Brak wolnych terminów')
    expect(text()).toContain('Ola Nowak nie ma wolnych terminów na tę usługę w najbliższych 4 tygodniach.')
  })

  it('offers a retry when the times cannot be loaded', async () => {
    let down = true
    api.availability.mockImplementation(() => {
      if (down) throw createError({ statusCode: 500 })
      return olaWeek
    })
    await mountDialog({ employees: [ola] })
    expect(text()).toContain('Nie udało się wczytać wolnych terminów.')

    down = false
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(button => button.textContent?.trim() === 'Spróbuj ponownie')!.click()
    await settle()
    expect(slotButtons()).toHaveLength(2)
  })

  it('asks for a page refresh, without a retry, when the service or employee is gone', async () => {
    api.availability.mockImplementation(() => {
      throw createError({ statusCode: 404 })
    })
    await mountDialog({ employees: [ola] })
    expect(text()).toContain('Oferta salonu właśnie się zmieniła. Odśwież stronę, aby zobaczyć aktualne usługi i pracowników.')
    expect(text()).not.toContain('Spróbuj ponownie')
  })

  it('says when nobody performs the service', async () => {
    await mountDialog({ employees: [kim] })
    expect(text()).toContain('Tej usługi nie wykonuje teraz żaden pracownik.')
    expect(api.availability).not.toHaveBeenCalled()
  })

  it('says when the employees could not be loaded', async () => {
    await mountDialog({ employees: [], employeesError: true })
    expect(text()).toContain('Nie udało się wczytać pracowników. Odśwież stronę.')
  })
})

describe('ServiceList booking', () => {
  it('opens the free times of the chosen service', async () => {
    const wrapper = await mountSuspended(ServiceList, { props: { services: [haircut], employees: [ola] }, attachTo: document.body })
    mounted.push(wrapper)
    document.body.querySelector<HTMLButtonElement>('button[aria-label="Umów: Strzyżenie męskie"]')!.click()
    await settle()
    expect(text()).toContain('Umów: Strzyżenie męskie')
    expect(api.availability).toHaveBeenCalledWith({ service_id: '1', employee_id: 'ola' })
    expect(api.availability).toHaveBeenCalledOnce()
  })
})

describe('parts of the day', () => {
  function tab(name: string) {
    return [...document.body.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(candidate => candidate.textContent?.trim() === name)!
  }

  async function open(name: string) {
    tab(name).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
    await settle()
  }

  it('splits the times at 12:00 and 17:00 and keeps the chosen time while browsing', async () => {
    api.availability.mockImplementation(() => availability('ola', [['2030-01-08', ['11:45', '12:00', '16:45', '17:00']], ['2030-01-09', ['17:15']]]))
    await mountDialog({ employees: [ola] })
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['11:45'])
    slotButtons()[0]!.click()
    await open('Po południu')
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['12:00', '16:45'])
    await open('Wieczorem')
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['17:00'])
    expect(text()).toContain('Wybrany termin: wt., 8 stycznia, 11:45')
  })

  it('opens the first part of the day with free times and disables the empty ones', async () => {
    api.availability.mockImplementation(() => availability('ola', [['2030-01-08', ['10:00']], ['2030-01-09', ['17:15']]]))
    await mountDialog({ employees: [ola] })
    document.body.querySelector<HTMLElement>('[data-value="2030-01-09"]')!.click()
    await settle()
    expect(slotButtons().map(button => button.textContent?.trim())).toEqual(['17:15'])
    expect(tab('Rano').disabled).toBe(true)
    expect(tab('Wieczorem').disabled).toBe(false)
  })
})
