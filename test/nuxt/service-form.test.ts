import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ServiceForm from '~/components/ServiceForm.vue'
import type { PanelService } from '~~/server/utils/services'
import { readJsonBody } from './support/endpoint'

const { addToast, api } = vi.hoisted(() => ({
  addToast: vi.fn(),
  api: { create: vi.fn(), update: vi.fn() }
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
registerEndpoint('/api/panel/services', { method: 'POST', handler: async event => api.create(await readJsonBody(event)) })
registerEndpoint('/api/panel/services/7', { method: 'PATCH', handler: async event => api.update(await readJsonBody(event)) })

const categories = [{ id: 1, name: 'Beard' }, { id: 2, name: 'Hair' }]
const service: PanelService = { id: 7, name: 'Strzyżenie męskie', category_id: 2, category: 'Hair', price: 80, duration_minutes: 45, active: true, archived_at: null }

beforeEach(() => {
  addToast.mockReset()
  api.create.mockReset()
  api.update.mockReset()
})

const mounted: { unmount: () => void }[] = []
afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function mountForm(props: Partial<InstanceType<typeof ServiceForm>['$props']> = {}) {
  const wrapper = await mountSuspended(ServiceForm, { props: { categories, ...props }, attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

function button(label: string) {
  const found = [...document.body.querySelectorAll('button')].find(candidate => candidate.textContent?.trim() === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

// The request goes through a real fetch to the registered endpoint, which takes more than one tick.
async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 50))
  await flushPromises()
}

async function submit(wrapper: Awaited<ReturnType<typeof mountForm>>) {
  await wrapper.get('form').trigger('submit')
  await settle()
}

describe('ServiceForm', () => {
  it('starts a new service with empty fields and shows Polish messages from the shared rules', async () => {
    const wrapper = await mountForm()
    expect(button('Dodaj usługę')).toBeTruthy()
    await submit(wrapper)
    expect(wrapper.text()).toContain('Podaj nazwę usługi')
    expect(wrapper.text()).toContain('Wybierz kategorię')
    expect(wrapper.text()).toContain('Podaj cenę')
    expect(wrapper.text()).toContain('Podaj czas trwania')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('explains the limits of the number fields', async () => {
    const wrapper = await mountForm({ service: { ...service, name: 'x'.repeat(81), category_id: 0, price: 79.5, duration_minutes: 42 } })
    await submit(wrapper)
    expect(wrapper.text()).toContain('Maksymalnie 80 znaków')
    expect(wrapper.text()).toContain('Wybierz kategorię z listy')
    expect(wrapper.text()).toContain('Podaj pełne złote od 0 do 10000')
    expect(wrapper.text()).toContain('Podaj od 5 do 480 minut, co 5')
    expect(api.update).not.toHaveBeenCalled()
  })

  it('saves changes of an existing service', async () => {
    api.update.mockReturnValue({ ...service, name: 'Skin fade' })
    const wrapper = await mountForm({ service })
    await wrapper.get('input[name="name"], input').setValue('Skin fade')
    await submit(wrapper)
    expect(api.update).toHaveBeenCalledWith({ name: 'Skin fade', category_id: 2, price: 80, duration_minutes: 45, active: true })
    expect(wrapper.emitted('saved')).toEqual([[{ ...service, name: 'Skin fade' }]])
  })

  it('adds a service through POST', async () => {
    api.create.mockReturnValue({ ...service, id: 8 })
    const wrapper = await mountForm()
    await wrapper.get('input[placeholder="np. Strzyżenie męskie"]').setValue('Nowa')
    const [price, duration] = wrapper.findAll('input[inputmode]')
    // The number fields commit their value on blur.
    for (const [input, value] of [[price!, '50'], [duration!, '30']] as const) {
      await input.setValue(value)
      await input.trigger('blur')
    }
    await wrapper.get('button[role="combobox"]').trigger('click')
    await settle()
    // Reka picks an option on pointerup, not on click.
    ;[...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.trim() === 'Beard')!
      .dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }))
    await settle()
    await submit(wrapper)
    expect(api.create).toHaveBeenCalledWith({ name: 'Nowa', category_id: 1, price: 50, duration_minutes: 30, active: true })
    expect(wrapper.emitted('saved')).toEqual([[{ ...service, id: 8 }]])
  })

  it('asks before deactivating and sends the change only after confirmation', async () => {
    api.update.mockReturnValue({ ...service, active: false })
    const wrapper = await mountForm({ service })
    await wrapper.get('button[role="switch"]').trigger('click')
    await submit(wrapper)
    expect(api.update).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Dezaktywować: Strzyżenie męskie?')

    button('Dezaktywuj').click()
    await settle()
    expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ active: false }))
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('saves an inactive service without asking again', async () => {
    api.update.mockReturnValue({ ...service, active: false })
    const wrapper = await mountForm({ service: { ...service, active: false } })
    await submit(wrapper)
    expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ active: false }))
  })

  it('marks the category when it no longer exists', async () => {
    api.update.mockImplementation(() => {
      throw createError({ statusCode: 400, data: { field: 'category_id' } })
    })
    const wrapper = await mountForm({ service })
    await submit(wrapper)
    expect(wrapper.text()).toContain('Tej kategorii już nie ma. Wybierz inną.')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('tells the page to reload when the service was archived meanwhile', async () => {
    api.update.mockImplementation(() => {
      throw createError({ statusCode: 409 })
    })
    const wrapper = await mountForm({ service })
    await submit(wrapper)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Tę usługę ktoś w międzyczasie zarchiwizował.', color: 'warning' }))
    expect(wrapper.emitted('outdated')).toHaveLength(1)
    expect(wrapper.emitted('saved')).toBeUndefined()
  })

  it('shows a toast for other errors and stops saving', async () => {
    api.update.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountForm({ service })
    await submit(wrapper)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się zapisać usługi. Spróbuj ponownie.', color: 'error' }))
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(wrapper.emitted('update:saving')).toEqual([[true], [false]])
  })

  it('offers archiving for an existing service only', async () => {
    const wrapper = await mountForm({ service })
    button('Archiwizuj').click()
    expect(wrapper.emitted('archive')).toHaveLength(1)
    mounted.splice(0).forEach(entry => entry.unmount())

    await mountForm()
    expect(() => button('Archiwizuj')).toThrow()
  })

  it('can be cancelled', async () => {
    const wrapper = await mountForm()
    button('Anuluj').click()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})
