import { expect, test } from './fixtures.ts'

test('the salon page is server-rendered with the active offer', async ({ page, request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('Barber Odra')
  expect(html).toContain('Hot towel shave')
  expect(html).not.toContain('Beard coloring')

  await page.goto('/')
  await expect(page).toHaveTitle('Barber Odra | Skeddy')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Barber Odra')
  // Other tests add services to the same database at the same time, so the exact count is not stable.
  await expect(page.getByRole('heading', { level: 3, name: 'Hot towel shave' })).toBeVisible()
  await expect(page.getByText(/^\d+ usług[ai]?$/)).toBeVisible()
})

test('the salon page server-renders only active employees', async ({ request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('Oliver Bennett')
  expect(html).toContain('Senior barber')
  expect(html).not.toContain('Ivy Brooks')
})

// Polish characters in the search are covered by the component tests; the seeded names are English.
test('searching services ignores case and can be cleared', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox', { name: 'Szukaj usługi po nazwie' })

  await search.fill('SHAVE')
  await expect(page.getByRole('heading', { level: 3, name: 'Hot towel shave' })).toBeVisible()
  await expect(page.getByText('1 usługa', { exact: true })).toBeVisible()

  await search.fill('xyz')
  await expect(page.getByText('Brak pasujących usług')).toBeVisible()
  await page.getByRole('button', { name: 'Wyczyść wyszukiwanie' }).click()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('heading', { level: 3, name: "Men's haircut" })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'Hot towel shave' })).toBeVisible()
})

test('an employee calendar opens with 28 days', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Zobacz dostępność' }).first().click()
  await expect(page.getByText(/dostępny \d+ z 28 dni/)).toBeVisible()
  await expect(page.getByRole('img', { name: /: (dostępny|niedostępny)/ })).toHaveCount(28)
})

test('the header leads to the login page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Panel' }).click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('heading', { name: 'Dobrze cię widzieć z powrotem' })).toBeVisible()
})
