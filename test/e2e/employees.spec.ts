import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { admin, logIn, password, signInWithApi } from './accounts.ts'
import { insecureOrigin } from './server.ts'

// Tests run in parallel against one database, so each one adds its own employee.
let counter = 0
function newEmployee(testInfo: { workerIndex: number }) {
  const id = `${testInfo.workerIndex}-${++counter}-${Date.now()}`
  return { name: 'Nina', lastName: `Stone${id.replaceAll('-', '')}`, email: `nina-${id}@skeddy.test` }
}

async function addEmployee(page: Page, person: { name: string, lastName: string, email: string }) {
  await page.getByRole('button', { name: 'Dodaj pracownika' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nowy pracownik' })
  await dialog.getByLabel('Imię').fill(person.name)
  await dialog.getByLabel('Nazwisko').fill(person.lastName)
  await dialog.getByLabel('E-mail').fill(person.email)
  await dialog.getByLabel('Stanowisko').fill('Barber')
  await dialog.getByRole('button', { name: 'Dodaj pracownika' }).click()

  const passwordDialog = page.getByRole('dialog', { name: `Hasło dla: ${person.name} ${person.lastName}` })
  const generated = await passwordDialog.getByTestId('one-time-password').textContent()
  expect(generated).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
  return { passwordDialog, generated: generated! }
}

test('the owner adds an employee, who must set a new password at first sign-in', async ({ page }, testInfo) => {
  const person = newEmployee(testInfo)
  await page.goto('/login')
  await logIn(page, admin.email)
  await page.getByRole('navigation').getByRole('link', { name: 'Pracownicy' }).click()
  await expect(page).toHaveURL('/panel/employees')

  const { passwordDialog, generated } = await addEmployee(page, person)
  await passwordDialog.getByRole('button', { name: 'Gotowe' }).click()
  await expect(passwordDialog).toBeHidden()
  await expect(page.getByText(generated)).toHaveCount(0)
  await expect(page.getByRole('row', { name: new RegExp(`${person.name} ${person.lastName}`) })).toContainText('Aktywny')

  await page.getByRole('button', { name: 'Wyloguj' }).click()
  await logIn(page, person.email, generated)
  await expect(page).toHaveURL('/panel/password-required')
  await expect(page.getByRole('heading', { name: 'Ustaw nowe hasło, aby kontynuować' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)

  await page.goto('/panel')
  await expect(page).toHaveURL('/panel/password-required')

  await expect(page.getByLabel('Obecne hasło')).toHaveCount(0)
  await page.getByLabel('Nowe hasło', { exact: true }).fill('nina-own-password')
  await page.getByLabel('Powtórz nowe hasło').fill('nina-own-password')
  await page.getByRole('button', { name: 'Ustaw hasło' }).click()
  await expect(page).toHaveURL('/panel')
  await expect(page.getByText(`Witaj, ${person.name}.`)).toBeVisible()

  await page.goto('/panel/password-required')
  await expect(page).toHaveURL('/panel')
})

test('a bad email does not hide the errors of the other fields', async ({ page }) => {
  await signInWithApi(page, admin.email)
  await page.goto('/panel/employees')
  await page.getByRole('button', { name: 'Dodaj pracownika' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nowy pracownik' })
  await dialog.getByLabel('E-mail').fill('nina@')
  await dialog.getByRole('button', { name: 'Dodaj pracownika' }).click()
  await expect(dialog.getByText('Podaj poprawny adres e-mail')).toBeVisible()
  await expect(dialog.getByText('Podaj imię')).toBeVisible()
  await expect(dialog.getByText('Podaj stanowisko')).toBeVisible()
})

test('a deactivated employee leaves the salon page and cannot sign in', async ({ page, browser }, testInfo) => {
  const person = newEmployee(testInfo)
  await signInWithApi(page, admin.email)
  await page.goto('/panel/employees')
  const { passwordDialog, generated } = await addEmployee(page, person)
  await passwordDialog.getByRole('button', { name: 'Gotowe' }).click()

  const fullName = `${person.name} ${person.lastName}`
  expect(await (await page.request.get('/')).text()).toContain(fullName)

  // A second browser keeps the employee's session, which deactivation must end.
  const employeeContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { 'x-e2e-client-ip': `10.200.${testInfo.workerIndex}.${counter}` } })
  const employeePage = await employeeContext.newPage()
  await signInWithApi(employeePage, person.email, generated)
  expect((await (await employeePage.request.get('/api/auth/get-session')).json())?.user.email).toBe(person.email)

  await page.getByRole('button', { name: `Edytuj: ${fullName}` }).click()
  await page.getByRole('switch', { name: 'Aktywny' }).click()
  await page.getByRole('button', { name: 'Zapisz' }).click()
  await page.getByRole('dialog', { name: `Dezaktywować: ${fullName}?` }).getByRole('button', { name: 'Dezaktywuj' }).click()
  await expect(page.getByRole('region', { name: /Notifications/ }).getByText(`Zapisano zmiany: ${fullName}`)).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(fullName) })).toContainText('Nieaktywny')

  expect(await (await page.request.get('/')).text()).not.toContain(fullName)
  expect(await (await employeePage.request.get('/api/auth/get-session')).json()).toBeNull()
  await employeeContext.close()

  await page.getByRole('button', { name: 'Wyloguj' }).click()
  await logIn(page, person.email, generated)
  await expect(page.getByRole('alert')).toHaveText('Konto jest nieaktywne. Skontaktuj się z właścicielem salonu.')
})

test.describe('copying the password over plain HTTP', () => {
  test('falls back to execCommand inside the click', async ({ browserName, playwright, extraHTTPHeaders }, testInfo) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can map a host name to the local server from the test.')
    // localhost and 127.0.0.1 count as secure contexts, so the app is opened under another name that resolves to the server.
    const browser = await playwright.chromium.launch({ args: ['--host-resolver-rules=MAP skeddy.test 127.0.0.1'] })
    const page = await browser.newPage({ extraHTTPHeaders })
    // API requests run in Node, which cannot resolve skeddy.test, and the browser cannot sign in from an origin
    // Better Auth does not trust. So the session cookie comes from 127.0.0.1 and is moved to the other host.
    const api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders })
    expect((await api.post('/api/auth/sign-in/email', { data: { email: admin.email, password } })).ok()).toBe(true)
    const { cookies } = await api.storageState()
    await api.dispose()
    await page.context().addCookies(cookies.map(({ name, value }) => ({ name, value, url: insecureOrigin })))

    await page.goto(`${insecureOrigin}/panel/employees`)
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false)

    expect(await page.evaluate(() => 'clipboard' in navigator)).toBe(false)

    // The copy event fires only when execCommand('copy') runs; its target holds the text it copies.
    await page.evaluate(() => {
      document.addEventListener('copy', (event) => {
        const field = event.target as HTMLTextAreaElement
        document.body.dataset.copied = field.value.slice(field.selectionStart, field.selectionEnd)
      })
    })
    const { passwordDialog, generated } = await addEmployee(page, newEmployee(testInfo))
    await passwordDialog.getByRole('button', { name: 'Kopiuj hasło' }).click()
    await expect(passwordDialog.getByRole('button', { name: 'Skopiowano hasło' })).toBeVisible()
    expect(await page.evaluate(() => document.body.dataset.copied)).toBe(generated)
    await browser.close()
  })
})
