import { expect, test } from './fixtures.ts'
import { addEmployee } from './accounts.ts'

test('a client picks a service and an employee, then a free day and time', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Umów: Men\'s haircut' }).click()
  const dialog = page.getByRole('dialog', { name: 'Umów: Men\'s haircut' })
  await dialog.getByRole('combobox', { name: 'Pracownik' }).click()
  await page.getByRole('option', { name: 'Maya Collins' }).click()

  // The first day with free times opens by itself; Maya works four days a week, so there is always one.
  await expect(dialog.getByRole('heading', { name: /^Wolne godziny: / })).toBeVisible()
  const times = dialog.getByRole('group', { name: 'Wolne godziny' }).getByRole('button')
  await expect(times.first()).toBeVisible()
  const time = (await times.first().textContent())!.trim()
  await times.first().click()
  await expect(dialog.getByText('Wybrany termin:')).toContainText(`${time} u Maya Collins.`)
})

test('a client is told when the employee has no free times', async ({ page }, testInfo) => {
  // The helper adds employees without working hours.
  const name = await addEmployee(page, testInfo, { categories: ['Hair'] })

  await page.goto('/')
  await page.getByRole('button', { name: 'Umów: Men\'s haircut' }).click()
  const dialog = page.getByRole('dialog', { name: 'Umów: Men\'s haircut' })
  await dialog.getByRole('combobox', { name: 'Pracownik' }).click()
  await page.getByRole('option', { name }).click()
  await expect(dialog.getByText('Brak wolnych terminów')).toBeVisible()
  await expect(dialog.getByText(`${name} nie ma wolnych terminów na tę usługę w najbliższych 4 tygodniach.`)).toBeVisible()
})
