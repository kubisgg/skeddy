import { expect, test } from './fixtures.ts'

test('the salon page is server-rendered with the active offer', async ({ page, request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('Barber Odra')
  expect(html).toContain('Strzyżenie męskie')
  expect(html).not.toContain('Koloryzacja brody')

  await page.goto('/')
  await expect(page).toHaveTitle('Barber Odra | Skeddy')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Barber Odra')
  await expect(page.getByText('9 usług')).toBeVisible()
})

test('the salon page server-renders only active employees', async ({ request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('Oliver Bennett')
  expect(html).toContain('Senior barber')
  expect(html).not.toContain('Ivy Brooks')
})

test('searching services ignores Polish characters and can be cleared', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox', { name: 'Szukaj usługi po nazwie' })

  await search.fill('brzytwa')
  await expect(page.getByRole('heading', { level: 3, name: 'Golenie brzytwą na gorąco' })).toBeVisible()
  await expect(page.getByText('1 usługa', { exact: true })).toBeVisible()

  await search.fill('xyz')
  await expect(page.getByText('Brak pasujących usług')).toBeVisible()
  await page.getByRole('button', { name: 'Wyczyść wyszukiwanie' }).click()
  await expect(search).toHaveValue('')
  await expect(page.getByText('9 usług')).toBeVisible()
})

test('an employee calendar opens with 28 days', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Zobacz dostępność' }).first().click()
  await expect(page.getByText(/dostępny \d+ z 28 dni/)).toBeVisible()
  await expect(page.getByRole('img', { name: /: (dostępny|niedostępny)/ })).toHaveCount(28)
})

test('the header leads to the login page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Zaloguj się' }).click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('heading', { name: 'Dobrze cię widzieć z powrotem' })).toBeVisible()
})
