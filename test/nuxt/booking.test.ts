import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ServiceList from '~/components/ServiceList.vue'
import type { PublicEmployee } from '~~/server/utils/employees'
import type { PublicService } from '~~/server/utils/services'
import { readJsonBody } from './support/endpoint'

const { api } = vi.hoisted(() => ({ api: { availability: vi.fn(), book: vi.fn() } }))

registerEndpoint('/api/availability', () => api.availability())
registerEndpoint('/api/bookings', { method: 'POST', handler: async event => api.book(await readJsonBody(event)) })

const haircut: PublicService = { id: 1, name: 'Strzyżenie męskie', category: 'Hair', price: 80, duration_minutes: 45 }
const ola: PublicEmployee = { id: 'ola', name: 'Ola', last_name: 'Nowak', categories: ['Hair'], job_title: 'Barber', rating_average: 4, rating_count: 1, work_hours: [], schedule_overrides: [] }

// Differs from the page in every field, so a confirmation built from local state would fail.
const booked: BookingConfirmation = {
  service: { name: 'Strzyżenie premium', duration_minutes: 60 },
  employee: { name: 'Aleksandra', last_name: 'Nowacka' },
  date: '2030-01-10',
  start_time: '13:00',
  end_time: '14:00',
  price: 95
}

function week(days: Record<string, string[]>) {
  return {
    service: { id: 1, name: haircut.name, duration_minutes: 45 },
    employee: { id: 'ola', name: 'Ola', last_name: 'Nowak' },
    days: Object.entries(days).map(([date, slots]) => ({ date, slots }))
  }
}

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  api.availability.mockReset().mockImplementation(() => week({ '2030-01-08': ['10:00', '10:15'], '2030-01-09': ['12:00', '12:15'] }))
  api.book.mockReset().mockImplementation(() => booked)
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  vi.useRealTimers()
})

// Requests go through a real fetch to the registered endpoint, which takes more than one tick.
async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 50))
  await flushPromises()
}

function dialog() {
  return document.body.querySelector<HTMLElement>('[role="dialog"]')
}

function text() {
  return dialog()?.textContent ?? ''
}

function buttons() {
  return [...dialog()!.querySelectorAll('button')]
}

function button(label: string) {
  const found = buttons().find(candidate => candidate.textContent?.trim() === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

async function click(label: string) {
  button(label).click()
  await settle()
}

function slotLabels() {
  return [...document.body.querySelectorAll('[role="group"][aria-label="Wolne godziny"] button')].map(slot => slot.textContent?.trim())
}

function field(name: string) {
  return dialog()!.querySelector<HTMLInputElement>(`input[name="${name}"]`)!
}

function errorOf(name: string) {
  const ids = field(name).getAttribute('aria-describedby')?.split(' ') ?? []
  return ids.map(id => document.getElementById(id)?.textContent?.trim()).join(' ')
}

function type(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    field(name).value = value
    field(name).dispatchEvent(new Event('input', { bubbles: true }))
  }
}

const details = { client_name: ' Jan ', client_last_name: 'Kowalski', client_phone: '600 700 800', client_email: 'Jan@Example.com' }

function submitForm() {
  dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

async function submit() {
  submitForm()
  await settle()
}

/** Opens the dialog on the second free day and continues to the contact form with 12:00 chosen. */
async function openContactForm() {
  const wrapper = await mountSuspended(ServiceList, { props: { services: [haircut], employees: [ola] }, attachTo: document.body })
  mounted.push(wrapper)
  document.body.querySelector<HTMLButtonElement>('button[aria-label="Umów: Strzyżenie męskie"]')!.click()
  await settle()
  dialog()!.querySelector<HTMLElement>('[data-value="2030-01-09"]')!.click()
  await settle()
  await click('12:00')
  await click('Dalej')
}

function holdBooking() {
  let answer!: (value: unknown) => void
  api.book.mockImplementation(() => new Promise((resolve) => {
    answer = resolve
  }))
  return (value: unknown) => answer(value)
}

function refuse(error: { statusCode: number, data?: unknown }) {
  api.book.mockImplementation(() => {
    throw createError(error)
  })
}

const failureText = 'Nie wiemy, czy wizyta się zapisała. Spróbuj ponownie, żeby to sprawdzić.'
const takenText = 'Ten termin nie jest już dostępny. Wybierz inny.'
const expiredText = 'Na ten termin jest już za późno. Wybierz inny.'

describe('booking a visit', () => {
  it('summarizes the visit above the contact form and starts in the first field', async () => {
    await openContactForm()
    const summary = dialog()!.querySelector('dl')!.textContent!
    for (const part of ['Strzyżenie męskie', 'Ola Nowak', 'śr., 9 stycznia', '12:00', formatPrice(80)]) {
      expect(summary).toContain(part)
    }
    expect(document.activeElement).toBe(field('client_name'))
    expect(field('client_name').autocomplete).toBe('given-name')
    expect(field('client_last_name').autocomplete).toBe('family-name')
    expect(field('client_phone').autocomplete).toBe('tel')
    expect(field('client_phone').type).toBe('tel')
  })

  it('sends the normalized details and shows the confirmation from the response', async () => {
    await openContactForm()
    type(details)
    await submit()
    expect(api.book).toHaveBeenCalledExactlyOnceWith({
      service_id: 1,
      employee_id: 'ola',
      date: '2030-01-09',
      start_time: '12:00',
      price: 80,
      duration_minutes: 45,
      attempt_id: expect.stringMatching(/^[0-9a-f]{32}$/),
      client_name: 'Jan',
      client_last_name: 'Kowalski',
      client_phone: '+48600700800',
      client_email: 'jan@example.com'
    })
    expect(text()).toContain('Wizyta umówiona')
    for (const part of ['Strzyżenie premium', 'Aleksandra Nowacka', 'czwartek', '10', 'stycznia', 'ul. Wyspowa 3, Wrocław', '13:00 – 14:00', formatPrice(95)]) {
      expect(text()).toContain(part)
    }
    expect(text()).not.toContain('Strzyżenie męskie')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Wizyta umówiona')
    expect(document.getElementById(document.activeElement!.getAttribute('aria-describedby')!)?.textContent).toContain('Aleksandra Nowacka')

    await click('Zamknij')
    expect(dialog()).toBeNull()
  })

  it('shows Polish messages for missing and invalid details and focuses the first wrong field', async () => {
    await openContactForm()
    await submit()
    expect(errorOf('client_name')).toBe('Podaj imię')
    expect(errorOf('client_last_name')).toBe('Podaj nazwisko')
    expect(errorOf('client_phone')).toBe('Podaj numer telefonu')
    expect(errorOf('client_email')).toBe('Podaj adres e-mail')

    type({ client_name: 'Jan', client_last_name: 'x'.repeat(51), client_phone: '12345', client_email: 'jan@' })
    await submit()
    expect(errorOf('client_name')).toBe('')
    expect(errorOf('client_last_name')).toBe('Maksymalnie 50 znaków')
    expect(errorOf('client_phone')).toBe('Podaj 9 cyfr albo numer z kodem kraju, np. +49')
    expect(errorOf('client_email')).toBe('Podaj poprawny adres e-mail')
    expect(document.activeElement).toBe(field('client_last_name'))
    expect(api.book).not.toHaveBeenCalled()
  })

  it('keeps the details and the chosen time when the client goes back to the times', async () => {
    await openContactForm()
    type(details)
    await click('Zmień termin')
    expect(text()).toContain('Wybrany termin: śr., 9 stycznia, 12:00')
    expect(document.activeElement?.textContent?.trim()).toBe('12:00')

    await click('12:15')
    await click('Dalej')
    expect(field('client_name').value).toBe(' Jan ')
    expect(field('client_phone').value).toBe('600 700 800')
    await submit()
    expect(api.book).toHaveBeenCalledWith(expect.objectContaining({ start_time: '12:15', client_name: 'Jan' }))
    expect(api.availability).toHaveBeenCalledOnce()
  })

  it('sends one request for a repeated submit and stays open until the response arrives', async () => {
    const answer = holdBooking()
    await openContactForm()
    type(details)
    submitForm()
    submitForm()
    await settle()
    await submit()
    expect(api.book).toHaveBeenCalledOnce()
    expect(button('Umów wizytę').disabled).toBe(true)
    expect(button('Zmień termin').disabled).toBe(true)
    expect(field('client_name').disabled).toBe(true)
    expect(dialog()!.querySelector<HTMLButtonElement>('[data-slot="close"]')!.disabled).toBe(true)

    dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await settle()
    expect(dialog()).not.toBeNull()

    answer(booked)
    await settle()
    expect(text()).toContain('Wizyta umówiona')

    dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await settle()
    expect(dialog()).toBeNull()
  })

  it('returns to fresh times of the same day, keeping the details, when the time was just taken', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 409 })
    api.availability.mockImplementation(() => week({ '2030-01-08': ['10:00'], '2030-01-09': ['12:15'] }))
    await submit()
    expect(api.availability).toHaveBeenCalledTimes(2)
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
    expect(document.activeElement?.textContent).toContain(takenText)
    expect(text()).toContain('Wolne godziny: śr., 9 stycznia')
    expect(slotLabels()).toEqual(['12:15'])

    await click('12:15')
    await click('Dalej')
    expect(field('client_last_name').value).toBe('Kowalski')
    await click('Zmień termin')
    expect(text()).not.toContain(takenText)
  })

  it('opens the first free day after a conflict when the chosen day has filled up', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 409 })
    api.availability.mockImplementation(() => week({ '2030-01-08': ['10:00'], '2030-01-09': [] }))
    await submit()
    expect(text()).toContain(takenText)
    expect(text()).toContain('Wolne godziny: wt., 8 stycznia')
  })

  it('stays on the chosen day when the times load only on a retry after a conflict', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 409 })
    // $fetch repeats a GET once by itself after a 5xx, which would hide the failure; it does not repeat a 403.
    api.availability.mockImplementationOnce(() => {
      throw createError({ statusCode: 403 })
    }).mockImplementation(() => week({ '2030-01-08': ['10:00'], '2030-01-09': ['12:15'] }))
    await submit()
    expect(text()).toContain('Nie udało się wczytać wolnych terminów.')
    await click('Spróbuj ponownie')
    expect(text()).toContain('Wolne godziny: śr., 9 stycznia')
  })

  it('asks for a page refresh when the service or employee left the offer', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 404 })
    await submit()
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
    expect(document.activeElement?.textContent).toContain('Oferta salonu właśnie się zmieniła. Odśwież stronę')
    expect(slotLabels()).toEqual([])
    expect(text()).not.toContain('Spróbuj ponownie')
  })

  it('puts the issues from the server on their fields', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 400, data: { issues: [{ field: 'client_phone', code: 'invalid' }] } })
    await submit()
    expect(errorOf('client_phone')).toBe('Podaj 9 cyfr albo numer z kodem kraju, np. +49')
    expect(document.activeElement).toBe(field('client_phone'))
    expect(text()).not.toContain(failureText)
  })

  it('shows a general message when the server rejects a value the form has no field for', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 400, data: { issues: [{ field: 'date', code: 'invalid' }] } })
    await submit()
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain(failureText)
  })

  it('stays on the form after another failure and books on the next attempt', async () => {
    await openContactForm()
    type(details)
    refuse({ statusCode: 500 })
    await submit()
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain(failureText)
    expect(field('client_name').value).toBe(' Jan ')
    expect(document.activeElement).toBe(button('Umów wizytę'))

    api.book.mockImplementation(() => booked)
    await submit()
    expect(api.book).toHaveBeenCalledTimes(2)
    expect(text()).toContain('Wizyta umówiona')
  })
})

describe('a chosen time that comes too close', () => {
  // The visit is at 12:00 on 9 January 2030 in the salon, so it can be booked until 11:30, 10:30 UTC.
  async function openAt(time: string) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(`2030-01-09T${time}Z`))
    api.availability.mockImplementation(() => week({ '2030-01-08': [], '2030-01-09': ['12:00', '12:15'] }))
    await openContactForm()
    type(details)
  }

  async function pass(minutes: number) {
    vi.advanceTimersByTime(minutes * 60_000)
    await settle()
  }

  it('sends the client from the form back to the times with an explanation', async () => {
    await openAt('10:20:00')
    await pass(5)
    expect(field('client_name').value).toBe(' Jan ')
    await pass(10)
    expect(document.activeElement?.textContent).toContain(expiredText)
    expect(slotLabels()).toEqual(['12:15'])

    await click('12:15')
    await click('Dalej')
    expect(field('client_name').value).toBe(' Jan ')
  })

  it('neither interrupts a request in flight nor hides its confirmation', async () => {
    const answer = holdBooking()
    await openAt('10:20:00')
    await submit()
    await pass(15)
    expect(button('Umów wizytę').disabled).toBe(true)
    expect(dialog()!.querySelector('dl')!.textContent).toContain('12:00')

    answer(booked)
    await settle()
    expect(text()).toContain('Wizyta umówiona')
    await pass(60)
    expect(text()).toContain('Wizyta umówiona')
    expect(text()).not.toContain('Wybierz dzień i godzinę')
  })

  it('lets the client retry a request that failed after the time had passed, and sends them back only when refused', async () => {
    let fail!: () => void
    api.book.mockImplementation(() => new Promise((_, reject) => {
      fail = () => reject(createError({ statusCode: 500 }))
    }))
    await openAt('10:20:00')
    await submit()
    await pass(15)
    fail()
    await settle()
    await pass(5)
    expect(text()).toContain(failureText)

    refuse({ statusCode: 409 })
    await submit()
    expect(text()).toContain(expiredText)
    expect(slotLabels()).toEqual(['12:15'])
  })

  it('shows the visit when the lost request had booked it and the time passed before the retry', async () => {
    await openAt('10:29:30')
    refuse({ statusCode: 502 })
    await submit()
    await pass(5)
    api.book.mockImplementation(() => booked)
    await submit()
    expect(text()).toContain('Wizyta umówiona')
  })

  it('keeps the client on the chosen time after a lost answer, until a retry gets a clear one', async () => {
    await openAt('10:20:00')
    refuse({ statusCode: 502 })
    await submit()
    expect(text()).toContain(failureText)
    expect(button('Zmień termin').disabled).toBe(true)

    // Wrong details say nothing about the lost request.
    refuse({ statusCode: 400, data: { issues: [{ field: 'client_phone', code: 'invalid' }] } })
    await submit()
    expect(button('Zmień termin').disabled).toBe(true)

    refuse({ statusCode: 409 })
    await submit()
    await click('12:15')
    await click('Dalej')
    expect(button('Zmień termin').disabled).toBe(false)
  })

  it('does not blame another client when the server refuses a time that has just come too close', async () => {
    await openAt('10:29:30')
    vi.setSystemTime(new Date('2030-01-09T10:30:10Z'))
    refuse({ statusCode: 409 })
    await submit()
    expect(text()).toContain(expiredText)
    expect(text()).not.toContain(takenText)
  })
})
