import { spawnSync } from 'node:child_process'
import { expect, test } from './fixtures.ts'
import { admin, employee, inactiveEmployee, logIn, password, signInWithApi } from './accounts.ts'

test.describe('login page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login')
  })

  test('fits the window without scrolling', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Zaloguj się' })).toBeVisible()
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    expect(height).toBe(page.viewportSize()!.height)
  })

  test('rejects a wrong password without moving the form', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Zaloguj się' })
    const before = await button.boundingBox()

    await logIn(page, admin.email, 'wrong-password')
    await expect(page.getByRole('alert')).toHaveText('Nieprawidłowy email lub hasło')
    expect(await button.boundingBox()).toEqual(before)
    await expect(page).toHaveURL('/login')
  })

  test('links back to the salon page', async ({ page }) => {
    await page.getByRole('link', { name: 'Wróć do strony salonu' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Barber Odra')
  })

  test('says when the server cannot be reached', async ({ page }) => {
    await page.route('**/api/auth/sign-in/email', route => route.abort('connectionrefused'))
    await logIn(page, admin.email)
    await expect(page.getByRole('alert')).toHaveText('Nie udało się zalogować. Spróbuj ponownie.')
    await expect(page.getByRole('button', { name: 'Zaloguj się' })).toBeEnabled()
  })

  test('says that a deactivated account is inactive only after the correct password', async ({ page }) => {
    await logIn(page, inactiveEmployee.email, 'wrong-password')
    await expect(page.getByRole('alert')).toHaveText('Nieprawidłowy email lub hasło')
    await logIn(page, inactiveEmployee.email)
    await expect(page.getByRole('alert')).toHaveText('Konto jest nieaktywne. Skontaktuj się z właścicielem salonu.')
    await expect(page).toHaveURL('/login')
  })
})

test.describe('panel', () => {
  test('sends a signed-out visitor to the login page', async ({ page }) => {
    await page.goto('/panel')
    await expect(page).toHaveURL('/login')
  })

  test('an admin logs in, reloads and logs out', async ({ page }) => {
    await page.goto('/login')
    await logIn(page, admin.email)

    await expect(page).toHaveURL('/panel')
    await expect(page).toHaveTitle('Panel · Skeddy')
    await expect(page.getByText(`Witaj, ${admin.name}.`)).toBeVisible()
    await expect(page.getByText(`${admin.name} ${admin.lastName}`)).toBeVisible()

    await page.reload()
    await expect(page.getByText(`Witaj, ${admin.name}.`)).toBeVisible()

    await page.getByRole('button', { name: 'Wyloguj' }).click()
    await expect(page).toHaveURL('/login')
    await page.goto('/panel')
    await expect(page).toHaveURL('/login')
  })

  test('a signed-in admin skips the login page', async ({ page }) => {
    await signInWithApi(page, admin.email)
    await page.goto('/login')
    await expect(page).toHaveURL('/panel')
  })

  test('an employee without permissions sees only their own schedule', async ({ page }) => {
    await page.goto('/login')
    await logIn(page, employee.email)
    await expect(page).toHaveURL('/panel')
    await expect(page.getByRole('navigation').getByRole('link')).toHaveText(['Mój grafik'])

    await page.getByRole('navigation').getByRole('link', { name: 'Mój grafik' }).click()
    await expect(page.getByRole('heading', { name: 'Mój grafik' })).toBeVisible()
    // The seed gives Leo hours on Sunday, when the salon is closed.
    await expect(page.getByRole('listitem').filter({ hasText: 'Niedziela' })).toContainText('Salon jest wtedy zamknięty')
    await expect(page.getByRole('button', { name: 'Zapisz' })).toHaveCount(0)

    await page.goto('/panel/employees')
    await expect(page.getByText('403')).toBeVisible()
    await expect(page.getByText('Access denied')).toBeVisible()
  })

  test('the panel API refuses an employee without the admin role', async ({ page }) => {
    await signInWithApi(page, employee.email)
    expect((await page.request.get('/api/panel/employees')).status()).toBe(403)
    expect((await page.request.get('/api/panel/me')).status()).toBe(200)
  })

  test('shows a 503 page when the session cannot be checked', async ({ page }) => {
    await signInWithApi(page, admin.email)
    await page.route('**/api/auth/get-session*', route => route.fulfill({ status: 500, body: '{}' }))
    await page.goto('/panel')
    await expect(page.getByText('503')).toBeVisible()
    await expect(page.getByText('Could not check the session')).toBeVisible()
  })

  test('stays in the panel when logging out fails', async ({ page }) => {
    await signInWithApi(page, admin.email)
    await page.goto('/panel')
    await page.route('**/api/auth/sign-out', route => route.fulfill({ status: 500, body: '{}' }))
    await page.getByRole('button', { name: 'Wyloguj' }).click()
    await expect(page.getByRole('region', { name: /Notifications/ }).getByText('Nie udało się wylogować. Spróbuj ponownie.')).toBeVisible()
    await expect(page).toHaveURL('/panel')
  })
})

test.describe('auth API', () => {
  test('has sign-up disabled', async ({ request }) => {
    const response = await request.post('/api/auth/sign-up/email', { data: { email: 'eve@skeddy.test', password, name: 'Eve', last_name: 'X' } })
    expect(response.status()).toBe(400)
  })

  test('rejects sign-in from a foreign origin', async ({ request }) => {
    const response = await request.post('/api/auth/sign-in/email', { data: { email: admin.email, password }, headers: { origin: 'https://evil.example' } })
    expect(response.status()).toBe(403)
  })
})

test('refuses to start the production build without BETTER_AUTH_URL', () => {
  const result = spawnSync(process.execPath, ['.output/server/index.mjs'], {
    encoding: 'utf8',
    timeout: 10_000,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      BETTER_AUTH_SECRET: 'e2e-secret-that-is-long-enough-for-better-auth'
    }
  })
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain('BETTER_AUTH_URL is not set.')
})

test('limits repeated sign-in attempts from one address', async ({ request }) => {
  const statuses = []
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await request.post('/api/auth/sign-in/email', { data: { email: admin.email, password: 'wrong-password' } })
    statuses.push(response.status())
  }
  expect(statuses).toEqual([401, 401, 401, 429])
})

test('does not let a spoofed X-Forwarded-For reset the sign-in limit', async ({ request }) => {
  const statuses = []
  for (let attempt = 1; attempt <= 4; attempt++) {
    const response = await request.post('/api/auth/sign-in/email', {
      data: { email: admin.email, password: 'wrong-password' },
      headers: { 'x-forwarded-for': `203.0.113.${attempt}` }
    })
    statuses.push(response.status())
  }
  expect(statuses).toEqual([401, 401, 401, 429])
})
