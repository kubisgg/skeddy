import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ServicesPage from '~/pages/panel/services.vue'
import type { PanelService } from '~~/server/utils/services'

const { addToast, api } = vi.hoisted(() => ({
  addToast: vi.fn(),
  api: { list: vi.fn(), categories: vi.fn(), archive: vi.fn(), restore: vi.fn(), restoreOther: vi.fn() }
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
registerEndpoint('/api/panel/services', { method: 'GET', handler: () => api.list() })
registerEndpoint('/api/panel/categories', () => api.categories())
registerEndpoint('/api/panel/services/1/archive', { method: 'POST', handler: () => api.archive() })
registerEndpoint('/api/panel/services/3/restore', { method: 'POST', handler: () => api.restore() })
registerEndpoint('/api/panel/services/4/restore', { method: 'POST', handler: () => api.restoreOther() })

const haircut: PanelService = { id: 1, name: 'Strzyżenie męskie', category_id: 1, category: 'Hair', price: 80, duration_minutes: 75, active: true, archived_at: null }
const coloring: PanelService = { ...haircut, id: 2, name: 'Koloryzacja brody', price: 70, duration_minutes: 30, active: false }
const shave: PanelService = { ...haircut, id: 3, name: 'Golenie brzytwą', price: 70, active: false, archived_at: '2026-12-01T10:00:00.000Z' }

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  addToast.mockReset()
  api.list.mockReset().mockReturnValue([haircut, coloring, shave])
  api.categories.mockReset().mockReturnValue([{ id: 1, name: 'Hair' }])
  api.archive.mockReset()
  api.restore.mockReset()
  api.restoreOther.mockReset()
  clearNuxtData()
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 50))
  await flushPromises()
}

async function mountPage() {
  const wrapper = await mountSuspended(ServicesPage, { attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

function button(label: string) {
  const found = [...document.body.querySelectorAll('button')].find(candidate => candidate.textContent?.trim() === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

function byLabel(label: string) {
  const found = document.body.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

async function openArchive() {
  const tab = [...document.body.querySelectorAll<HTMLElement>('[role="tab"]')].find(candidate => candidate.textContent?.includes('Archiwum'))!
  // Reka switches tabs on mousedown.
  tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  await settle()
}

// Archiving starts from the edit form; its button opens the confirmation on top of the form.
async function askToArchiveHaircut() {
  byLabel('Edytuj: Strzyżenie męskie').click()
  await settle()
  ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(candidate => candidate.textContent?.trim() === 'Archiwizuj')!.click()
  await settle()
}

function confirmArchive() {
  // The confirm dialog opens last, so its button comes after the one in the form.
  ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].filter(candidate => candidate.textContent?.trim() === 'Archiwizuj').at(-1)!.click()
}

function rows(wrapper: { findAll: (selector: 'tbody tr') => { text: () => string }[] }) {
  return wrapper.findAll('tbody tr').map(row => row.text().replace(/\s/g, ' '))
}

describe('services page', () => {
  it('lists active and inactive services with category, duration and price', async () => {
    const wrapper = await mountPage()
    const rows = wrapper.findAll('tbody tr').map(row => row.text().replace(/\s/g, ' '))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('Strzyżenie męskie')
    expect(rows[0]).toContain('Hair')
    expect(rows[0]).toContain('1 godz. 15 min')
    expect(rows[0]).toContain('80 zł')
    expect(rows[0]).toContain('Aktywna')
    expect(rows[1]).toContain('Nieaktywna')
  })

  it('says when the list cannot be loaded', async () => {
    api.list.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Nie udało się wczytać usług. Odśwież stronę.')
  })

  it('warns when the categories cannot be loaded, but still lists the services', async () => {
    api.categories.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Nie udało się wczytać kategorii.')
    expect(rows(wrapper)).toHaveLength(2)
  })

  it('has no categories warning when they load', async () => {
    const wrapper = await mountPage()
    expect(wrapper.text()).not.toContain('Nie udało się wczytać kategorii.')
  })

  it('closes the form and reloads the list when the edited service turns out archived', async () => {
    const wrapper = await mountPage()
    byLabel('Edytuj: Strzyżenie męskie').click()
    await settle()
    wrapper.findComponent({ name: 'ServiceForm' }).vm.$emit('outdated')
    await settle()
    expect(document.body.textContent).not.toContain('Edycja: Strzyżenie męskie')
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('confirms a new service with a toast and reloads the list', async () => {
    const wrapper = await mountPage()
    button('Dodaj usługę').click()
    await settle()
    expect(document.body.textContent).toContain('Nowa usługa')

    wrapper.findComponent({ name: 'ServiceForm' }).vm.$emit('saved', { ...haircut, id: 3, name: 'Skin fade' })
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dodano: Skin fade', color: 'success' }))
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('confirms a saved edit with a toast', async () => {
    const wrapper = await mountPage()
    ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Koloryzacja brody')!.element as HTMLButtonElement).click()
    await settle()
    expect(document.body.textContent).toContain('Edycja: Koloryzacja brody')
    wrapper.findComponent({ name: 'ServiceForm' }).vm.$emit('saved', coloring)
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Zapisano zmiany: Koloryzacja brody' }))
  })

  it('keeps the form open while it saves', async () => {
    const wrapper = await mountPage()
    button('Dodaj usługę').click()
    await settle()
    wrapper.findComponent({ name: 'ServiceForm' }).vm.$emit('update:saving', true)
    await settle()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    expect(document.body.textContent).toContain('Nowa usługa')

    wrapper.findComponent({ name: 'ServiceForm' }).vm.$emit('update:saving', false)
    wrapper.findComponent({ name: 'ServiceForm' }).vm.$emit('cancel')
    await settle()
    expect(document.body.textContent).not.toContain('Nowa usługa')
  })
})

describe('services archive', () => {
  it('keeps archived services off the main list and counts both tabs', async () => {
    const wrapper = await mountPage()
    expect(rows(wrapper).some(row => row.includes('Golenie brzytwą'))).toBe(false)
    const tabs = [...document.body.querySelectorAll('[role="tab"]')].map(tab => tab.textContent?.replace(/\s/g, ''))
    expect(tabs).toEqual(['Usługi2', 'Archiwum1'])
  })

  it('shows archived services with the archive date and a restore button', async () => {
    const wrapper = await mountPage()
    await openArchive()
    const archived = rows(wrapper)
    expect(archived).toHaveLength(1)
    expect(archived[0]).toContain('Golenie brzytwą')
    expect(archived[0]).toContain('1 gru 2026')
    expect(byLabel('Przywróć: Golenie brzytwą')).toBeTruthy()
  })

  it('says when the archive is empty', async () => {
    api.list.mockReturnValue([haircut])
    const wrapper = await mountPage()
    await openArchive()
    expect(wrapper.text()).toContain('Archiwum jest puste.')
  })

  it('offers archiving only from the edit form', async () => {
    await mountPage()
    expect(document.body.querySelector('button[aria-label^="Archiwizuj"]')).toBeNull()
  })

  it('archives a service after confirmation, closes the form and reloads the list', async () => {
    api.archive.mockReturnValue({ ...haircut, active: false, archived_at: '2026-12-10T10:00:00.000Z' })
    await mountPage()
    await askToArchiveHaircut()
    expect(document.body.textContent).toContain('Zarchiwizować: Strzyżenie męskie?')
    expect(api.archive).not.toHaveBeenCalled()

    confirmArchive()
    await settle()
    expect(api.archive).toHaveBeenCalledOnce()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Zarchiwizowano: Strzyżenie męskie', color: 'success' }))
    expect(api.list).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).not.toContain('Zarchiwizować: Strzyżenie męskie?')
    expect(document.body.textContent).not.toContain('Edycja: Strzyżenie męskie')
  })

  it('keeps the dialog open and shows a toast when archiving fails', async () => {
    api.archive.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    await mountPage()
    await askToArchiveHaircut()
    confirmArchive()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się zarchiwizować usługi. Spróbuj ponownie.', color: 'error' }))
    expect(document.body.textContent).toContain('Zarchiwizować: Strzyżenie męskie?')
  })

  it('refreshes instead of asking to retry when someone archived the service first', async () => {
    api.archive.mockImplementation(() => {
      throw createError({ statusCode: 409 })
    })
    await mountPage()
    await askToArchiveHaircut()
    confirmArchive()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Usługę „Strzyżenie męskie” ktoś w międzyczasie zmienił.', color: 'warning' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    expect(document.body.textContent).not.toContain('Zarchiwizować: Strzyżenie męskie?')
    expect(document.body.textContent).not.toContain('Edycja: Strzyżenie męskie')
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('refreshes instead of asking to retry when someone restored the service first', async () => {
    api.restore.mockImplementation(() => {
      throw createError({ statusCode: 409 })
    })
    await mountPage()
    await openArchive()
    byLabel('Przywróć: Golenie brzytwą').click()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Usługę „Golenie brzytwą” ktoś w międzyczasie zmienił.', color: 'warning' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('restores a service and says it is inactive', async () => {
    api.restore.mockReturnValue({ ...shave, archived_at: null })
    await mountPage()
    await openArchive()
    byLabel('Przywróć: Golenie brzytwą').click()
    await settle()
    expect(api.restore).toHaveBeenCalledOnce()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Przywrócono: Golenie brzytwą', description: expect.stringContaining('nieaktywna') }))
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('keeps each restore button busy until its own request finishes', async () => {
    const blending: PanelService = { ...shave, id: 4, name: 'Kamuflaż siwizny' }
    api.list.mockReturnValue([haircut, shave, blending])
    let finishShave!: (value: unknown) => void
    let finishBlending!: (value: unknown) => void
    api.restore.mockReturnValue(new Promise((resolve) => {
      finishShave = resolve
    }))
    api.restoreOther.mockReturnValue(new Promise((resolve) => {
      finishBlending = resolve
    }))
    await mountPage()
    await openArchive()

    byLabel('Przywróć: Golenie brzytwą').click()
    await settle()
    byLabel('Przywróć: Kamuflaż siwizny').click()
    await settle()
    expect(byLabel('Przywróć: Golenie brzytwą').disabled).toBe(true)
    expect(byLabel('Przywróć: Kamuflaż siwizny').disabled).toBe(true)

    // A second click on a running restore must not send a duplicate request.
    byLabel('Przywróć: Golenie brzytwą').click()
    await settle()
    expect(api.restore).toHaveBeenCalledOnce()

    finishShave({ ...shave, archived_at: null })
    await settle()
    expect(byLabel('Przywróć: Golenie brzytwą').disabled).toBe(false)
    expect(byLabel('Przywróć: Kamuflaż siwizny').disabled).toBe(true)

    finishBlending({ ...blending, archived_at: null })
    await settle()
    expect(byLabel('Przywróć: Kamuflaż siwizny').disabled).toBe(false)
  })

  it('shows a toast when restoring fails', async () => {
    api.restore.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    await mountPage()
    await openArchive()
    byLabel('Przywróć: Golenie brzytwą').click()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się przywrócić usługi. Spróbuj ponownie.', color: 'error' }))
  })
})
