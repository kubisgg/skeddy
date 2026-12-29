import type { Page } from '@playwright/test'

// Seeded by scripts/reset-db.ts when the web server starts.
export const password = 'ZAQ!2wsx'
export const admin = { email: 'admin@skeddy.local', name: 'Sam', lastName: 'Carter' }
export const employee = { email: 'leo@skeddy.local', name: 'Leo', lastName: 'Hart' }
export const inactiveEmployee = { email: 'ivy@skeddy.local', name: 'Ivy', lastName: 'Brooks' }

export async function logIn(page: Page, email: string, pass = password) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Hasło').fill(pass)
  await page.getByRole('button', { name: 'Zaloguj się' }).click()
}

/** Signs in through the API, so the browser context gets the session cookie without the login form. */
export async function signInWithApi(page: Page, email: string, pass = password) {
  const response = await page.request.post('/api/auth/sign-in/email', { data: { email, password: pass } })
  if (!response.ok()) {
    throw new Error(`Sign-in failed with ${response.status()}`)
  }
}

/**
 * Adds an active employee through the API, then signs out, and returns their full name. They work every day the
 * salon is open when `hours` is given, else never.
 * The last name is unique because the tests share one database.
 */
export async function addEmployee(page: Page, testInfo: { workerIndex: number }, options: { categories?: string[], hours?: { start_time: string, end_time: string } } = {}) {
  await signInWithApi(page, admin.email)
  const categories = await (await page.request.get('/api/panel/categories')).json() as { id: number, name: string }[]
  const lastName = `Test${testInfo.workerIndex}${Date.now()}`
  const response = await page.request.post('/api/panel/employees', {
    data: {
      name: 'Nina',
      last_name: lastName,
      email: `${lastName.toLowerCase()}@skeddy.test`,
      job_title: 'Barber',
      category_ids: (options.categories ?? []).map(name => categories.find(category => category.name === name)!.id),
      active: true,
      permissions: []
    }
  })
  if (!response.ok()) {
    throw new Error(`Adding an employee failed with ${response.status()}`)
  }
  if (options.hours) {
    const { employee } = await response.json() as { employee: { id: string } }
    const saved = await page.request.put(`/api/panel/schedules/${employee.id}/work-hours`, { data: Array(7).fill(options.hours) })
    if (!saved.ok()) {
      throw new Error(`Setting the working hours failed with ${saved.status()}`)
    }
  }
  await page.context().clearCookies()
  return `Nina ${lastName}`
}
