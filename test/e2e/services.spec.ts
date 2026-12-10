import { expect, test } from './fixtures.ts'
import { admin, employee, signInWithApi } from './accounts.ts'

// Seeded with the services permission, and no admin role.
const serviceManager = { email: 'maya@skeddy.local' }

// Tests run in parallel against one database, so each one adds its own service.
let counter = 0
function serviceName(testInfo: { workerIndex: number }) {
  return `Usługa testowa ${testInfo.workerIndex}-${++counter}-${Date.now()}`
}

test('the owner adds a service, changes its price and deactivates it, and the salon page follows', async ({ page }, testInfo) => {
  const name = serviceName(testInfo)
  await signInWithApi(page, admin.email)
  await page.goto('/panel')
  await page.getByRole('navigation').getByRole('link', { name: 'Usługi' }).click()
  await expect(page).toHaveURL('/panel/services')

  await page.getByRole('button', { name: 'Dodaj usługę' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nowa usługa' })
  await dialog.getByLabel('Nazwa').fill(name)
  await dialog.getByRole('combobox', { name: 'Kategoria' }).click()
  await page.getByRole('option', { name: 'Hair' }).click()
  await dialog.getByLabel('Cena (zł)').fill('85')
  await dialog.getByLabel('Czas trwania (min)').fill('40')
  await dialog.getByRole('button', { name: 'Dodaj usługę' }).click()
  await expect(page.getByRole('region', { name: /Notifications/ }).getByText(`Dodano: ${name}`)).toBeVisible()
  const row = page.getByRole('row', { name: new RegExp(name) })
  await expect(row).toContainText('85 zł')
  await expect(row).toContainText('Aktywna')

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Usługi' }).getByRole('listitem').filter({ hasText: name })).toContainText('85 zł')

  await page.goto('/panel/services')
  await page.getByRole('button', { name: `Edytuj: ${name}` }).click()
  const edit = page.getByRole('dialog', { name: `Edycja: ${name}` })
  await edit.getByLabel('Cena (zł)').fill('95')
  await edit.getByRole('button', { name: 'Zapisz' }).click()
  await expect(row).toContainText('95 zł')
  // The price is formatted with a non-breaking space.
  expect(await (await page.request.get('/')).text()).toMatch(new RegExp(`${name}[\\s\\S]*?95\\szł`))

  await page.getByRole('button', { name: `Edytuj: ${name}` }).click()
  await page.getByRole('switch', { name: 'Aktywna' }).click()
  await page.getByRole('button', { name: 'Zapisz' }).click()
  await page.getByRole('dialog', { name: `Dezaktywować: ${name}?` }).getByRole('button', { name: 'Dezaktywuj' }).click()
  await expect(row).toContainText('Nieaktywna')
  expect(await (await page.request.get('/')).text()).not.toContain(name)
})

test('staff with the services permission manage services but not employees', async ({ page }) => {
  await signInWithApi(page, serviceManager.email)
  await page.goto('/panel')
  const navigation = page.getByRole('navigation')
  await expect(navigation.getByRole('link', { name: 'Usługi' })).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Pracownicy' })).toHaveCount(0)

  await navigation.getByRole('link', { name: 'Usługi' }).click()
  await expect(page.getByRole('row', { name: /Beard coloring/ })).toContainText('Nieaktywna')
})

test('staff without the permission cannot open the services', async ({ page }) => {
  await signInWithApi(page, employee.email)
  await page.goto('/panel')
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Usługi' })).toHaveCount(0)

  await page.goto('/panel/services')
  await expect(page.getByText('403')).toBeVisible()
  await expect(page.getByText('Access denied')).toBeVisible()
  expect((await page.request.get('/api/panel/services')).status()).toBe(403)
})

test('an archived service leaves the list and the offer, and comes back inactive when restored', async ({ page }, testInfo) => {
  const name = serviceName(testInfo)
  await signInWithApi(page, admin.email)
  await page.goto('/panel/services')
  await page.getByRole('button', { name: 'Dodaj usługę' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nowa usługa' })
  await dialog.getByLabel('Nazwa').fill(name)
  await dialog.getByRole('combobox', { name: 'Kategoria' }).click()
  await page.getByRole('option', { name: 'Beard' }).click()
  await dialog.getByLabel('Cena (zł)').fill('55')
  await dialog.getByLabel('Czas trwania (min)').fill('30')
  await dialog.getByRole('button', { name: 'Dodaj usługę' }).click()
  const row = page.getByRole('row', { name: new RegExp(name) })
  await expect(row).toContainText('Aktywna')
  expect(await (await page.request.get('/')).text()).toContain(name)

  await page.getByRole('button', { name: `Edytuj: ${name}` }).click()
  await page.getByRole('dialog', { name: `Edycja: ${name}` }).getByRole('button', { name: 'Archiwizuj' }).click()
  await page.getByRole('dialog', { name: `Zarchiwizować: ${name}?` }).getByRole('button', { name: 'Archiwizuj' }).click()
  await expect(page.getByRole('region', { name: /Notifications/ }).getByText(`Zarchiwizowano: ${name}`)).toBeVisible()
  await expect(row).toHaveCount(0)
  expect(await (await page.request.get('/')).text()).not.toContain(name)

  await page.getByRole('tab', { name: /Archiwum/ }).click()
  await expect(row).toBeVisible()
  await page.getByRole('button', { name: `Przywróć: ${name}` }).click()
  await expect(page.getByRole('region', { name: /Notifications/ }).getByText(`Przywrócono: ${name}`)).toBeVisible()
  await expect(row).toHaveCount(0)

  await page.getByRole('tab', { name: /Usługi/ }).click()
  await expect(row).toContainText('Nieaktywna')
  expect(await (await page.request.get('/')).text()).not.toContain(name)
})
