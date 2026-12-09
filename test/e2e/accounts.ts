import type { Page } from '@playwright/test'

// Seeded by scripts/reset-db.ts when the web server starts.
export const password = 'ZAQ!2wsx'
export const admin = { email: 'admin@skeddy.local', name: 'Admin', lastName: 'Account' }
export const user = { email: 'user@skeddy.local' }

export async function logIn(page: Page, email: string, pass = password) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Hasło').fill(pass)
  await page.getByRole('button', { name: 'Zaloguj się' }).click()
}

/** Signs in through the API, so the browser context gets the session cookie without the login form. */
export async function signInWithApi(page: Page, email: string) {
  const response = await page.request.post('/api/auth/sign-in/email', { data: { email, password } })
  if (!response.ok()) {
    throw new Error(`Sign-in failed with ${response.status()}`)
  }
}
