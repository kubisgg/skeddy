import type { Page } from '@playwright/test'
import { addEmployee } from './accounts.ts'
import { expect, test } from './fixtures.ts'
import { newAttemptId } from '../../shared/utils/booking-rules.ts'

const service = 'Men\'s haircut'
// Every test books its own employee, because all browsers share one database.
const staff = { categories: ['Hair'], hours: { start_time: '10:00', end_time: '20:00' } }

/** Chooses the employee's first free time and continues to the contact form; returns the time. */
async function openContactForm(page: Page, employee: string) {
  const dialog = page.getByRole('dialog')
  await page.goto('/')
  await page.getByRole('button', { name: `Umów: ${service}` }).click()
  await dialog.getByRole('combobox', { name: 'Pracownik' }).click()
  await page.getByRole('option', { name: employee }).click()
  const first = dialog.getByRole('group', { name: 'Wolne godziny' }).getByRole('button').first()
  const time = (await first.textContent())!.trim()
  await first.click()
  // Clicking would scroll to the button by itself, so this checks that a client sees it without scrolling.
  await expect(dialog.getByRole('button', { name: 'Dalej' })).toBeInViewport({ ratio: 1 })
  await dialog.getByRole('button', { name: 'Dalej' }).click()
  return time
}

async function fillContact(page: Page) {
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Imię').fill('Anna')
  await dialog.getByLabel('Nazwisko').fill('Nowak')
  await dialog.getByLabel('Telefon').fill('600 700 800')
  await dialog.getByLabel('E-mail').fill('anna@example.com')
}

/** A booking request for the employee's first free time, as another client would send it. */
async function firstFreeBooking(page: Page, employee: string) {
  const services = await (await page.request.get('/api/services')).json() as { id: number, name: string, price: number, duration_minutes: number }[]
  const employees = await (await page.request.get('/api/employees')).json() as { id: string, name: string, last_name: string }[]
  const { id: service_id, price, duration_minutes } = services.find(entry => entry.name === service)!
  const employee_id = employees.find(entry => `${entry.name} ${entry.last_name}` === employee)!.id
  const { days } = await (await page.request.get('/api/availability', { params: { service_id, employee_id } })).json() as { days: { date: string, slots: string[] }[] }
  const day = days.find(entry => entry.slots.length)!
  return { service_id, employee_id, date: day.date, start_time: day.slots[0]!, price, duration_minutes, client_name: 'Jan', client_last_name: 'Kowalski', client_phone: '500600700', client_email: 'jan@example.com', attempt_id: newAttemptId() }
}

test('a client books a visit and the time is no longer offered', async ({ page }, testInfo) => {
  const employee = await addEmployee(page, testInfo, staff)
  const dialog = page.getByRole('dialog')
  const time = await openContactForm(page, employee)

  await dialog.getByLabel('E-mail').fill('anna@')
  await dialog.getByRole('button', { name: 'Umów wizytę' }).click()
  await expect(dialog.getByText('Podaj numer telefonu')).toBeVisible()
  await expect(dialog.getByText('Podaj poprawny adres e-mail')).toBeVisible()

  await fillContact(page)
  await dialog.getByRole('button', { name: 'Umów wizytę' }).click()
  await expect(dialog.getByRole('heading', { name: 'Wizyta umówiona' })).toBeVisible()
  await expect(dialog).toContainText(employee)
  await expect(dialog).toContainText(`${time} – `)

  await dialog.getByRole('button', { name: 'Zamknij' }).click()
  await expect(dialog).toBeHidden()
  expect(await openContactForm(page, employee)).not.toBe(time)
})

test('a client whose time was just taken picks another one without retyping their details', async ({ page }, testInfo) => {
  const employee = await addEmployee(page, testInfo, staff)
  const dialog = page.getByRole('dialog')
  const booking = await firstFreeBooking(page, employee)
  const time = await openContactForm(page, employee)
  expect(time).toBe(booking.start_time)
  await fillContact(page)

  expect((await page.request.post('/api/bookings', { data: booking })).status()).toBe(201)
  await dialog.getByRole('button', { name: 'Umów wizytę' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Ten termin nie jest już dostępny.')
  await expect(dialog.getByRole('button', { name: time, exact: true })).toHaveCount(0)

  await dialog.getByRole('group', { name: 'Wolne godziny' }).getByRole('button').first().click()
  await dialog.getByRole('button', { name: 'Dalej' }).click()
  await expect(dialog.getByLabel('Telefon')).toHaveValue('600 700 800')
  await dialog.getByRole('button', { name: 'Umów wizytę' }).click()
  await expect(dialog.getByRole('heading', { name: 'Wizyta umówiona' })).toBeVisible()
})

test('a client who lost the answer gets the visit already booked instead of a second one', async ({ page }, testInfo) => {
  const employee = await addEmployee(page, testInfo, staff)
  const dialog = page.getByRole('dialog')
  const time = await openContactForm(page, employee)
  await fillContact(page)

  // The server books the visit, but its answer never reaches the page.
  await page.route('**/api/bookings', async (route) => {
    expect((await route.fetch()).status()).toBe(201)
    await route.abort()
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Umów wizytę' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Nie wiemy, czy wizyta się zapisała.')
  await expect(dialog.getByRole('button', { name: 'Zmień termin' })).toBeDisabled()

  await dialog.getByRole('button', { name: 'Umów wizytę' }).click()
  await expect(dialog.getByRole('heading', { name: 'Wizyta umówiona' })).toBeVisible()
  await expect(dialog).toContainText(`${time} – `)
})

test('only one of several simultaneous requests for the same time gets it', async ({ page }, testInfo) => {
  const booking = await firstFreeBooking(page, await addEmployee(page, testInfo, staff))
  const responses = await Promise.all(Array.from({ length: 5 }, () => page.request.post('/api/bookings', { data: { ...booking, attempt_id: newAttemptId() } })))
  expect(responses.map(response => response.status()).sort()).toEqual([201, 409, 409, 409, 409])
})
