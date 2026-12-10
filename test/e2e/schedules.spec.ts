import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { admin, logIn, signInWithApi } from './accounts.ts'

// Seeded with the schedules permission but without the admin role.
const scheduler = { email: 'oliver@skeddy.local' }

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
const labelFormatter = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })

/** The days of the 28-day public calendar from today, as "YYYY-MM-DD" with their weekday, 0 being Monday. */
function calendarDays() {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number]
  return Array.from({ length: 28 }, (_, offset) => {
    const date = new Date(Date.UTC(year, month - 1, day + offset))
    return { date, iso: date.toISOString().slice(0, 10), weekday: (date.getUTCDay() + 6) % 7 }
  })
}

function dayLabel(date: Date, hours: string | null) {
  return `${labelFormatter.format(date)}: ${hours ? `dostępny, ${hours}` : 'niedostępny'}`
}

// Tests share one database, so the schedule is edited for an employee the test adds through the API.
async function addEmployee(page: Page, testInfo: { workerIndex: number }) {
  await signInWithApi(page, admin.email)
  const lastName = `Grafik${testInfo.workerIndex}${Date.now()}`
  const response = await page.request.post('/api/panel/employees', {
    data: { name: 'Nina', last_name: lastName, email: `${lastName.toLowerCase()}@skeddy.test`, job_title: 'Barber', category_ids: [], active: true, permissions: [] }
  })
  expect(response.ok()).toBe(true)
  await page.context().clearCookies()
  return `Nina ${lastName}`
}

/** Types into a Nuxt UI time field: its segments take digits and move on by themselves. */
async function typeTime(field: Locator, time: string) {
  await field.getByRole('spinbutton').first().click()
  await field.page().keyboard.type(time.replace(':', ''))
}

test('staff with the schedules permission change a schedule, and the public calendar follows', async ({ page }, testInfo) => {
  const name = await addEmployee(page, testInfo)
  const days = calendarDays()
  // The first Monday after today, so the override date is never in the past.
  const offDay = days.slice(1).find(day => day.weekday === 0)!

  await page.goto('/login')
  await logIn(page, scheduler.email)
  await page.getByRole('navigation').getByRole('link', { name: 'Grafiki' }).click()
  await expect(page).toHaveURL(/\/panel\/schedules/)

  await page.getByRole('button', { name: 'Pracownik' }).click()
  await page.getByRole('option', { name }).click()
  await expect(page).toHaveURL(/employee=/)

  // Monday 10:00–18:00, plus Sunday, when the salon is closed: saving works, with a warning.
  await page.getByRole('switch', { name: 'Poniedziałek: pracuje' }).click()
  await typeTime(page.getByRole('group', { name: 'Poniedziałek, do' }), '18:00')
  await page.getByRole('switch', { name: 'Niedziela: pracuje' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Niedziela' })).toContainText('Salon jest wtedy zamknięty')
  await page.getByRole('button', { name: 'Zapisz' }).click()
  await expect(page.getByRole('region', { name: /Notifications/ }).getByText(`Zapisano godziny: ${name}`)).toBeVisible()

  await page.getByRole('button', { name: 'Dodaj wyjątek' }).click()
  const dialog = page.getByRole('dialog', { name: `Nowy wyjątek: ${name}` })
  const [year, month, day] = offDay.iso.split('-')
  await dialog.getByRole('group', { name: 'Data' }).getByRole('spinbutton').first().click()
  await page.keyboard.type(`${day}${month}${year}`)
  await dialog.getByRole('radio', { name: 'Dzień wolny' }).click()
  await dialog.getByRole('button', { name: 'Dodaj wyjątek' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('listitem').filter({ hasText: 'Dzień wolny' })).toHaveCount(1)

  await page.goto('/')
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) })
  await card.getByRole('button', { name: 'Zobacz dostępność' }).click()
  const labels = await page.getByRole('img', { name: /: (dostępny|niedostępny)/ }).evaluateAll(cells => cells.map(cell => cell.getAttribute('aria-label')))
  expect(labels).toEqual(days.map(({ date, iso, weekday }) => dayLabel(date, weekday === 0 && iso !== offDay.iso ? '10:00–18:00' : null)))
})
