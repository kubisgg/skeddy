import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import EmployeesPage from '~/pages/panel/employees.vue'
import type { PanelEmployee } from '~~/server/utils/employees'

const { addToast, api } = vi.hoisted(() => ({
  addToast: vi.fn(),
  api: { list: vi.fn(), reset: vi.fn(), me: vi.fn() }
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
mockNuxtImport('authClient', () => ({ useSession: () => ref({ data: { user: { id: 'owner' } } }) }))
registerEndpoint('/api/panel/employees', { method: 'GET', handler: () => api.list() })
registerEndpoint('/api/panel/categories', () => [{ id: 1, name: 'Hair' }])
registerEndpoint('/api/panel/employees/e1/reset-password', { method: 'POST', handler: () => api.reset() })
registerEndpoint('/api/panel/me', () => api.me())

const ola: PanelEmployee = { id: 'e1', name: 'Ola', last_name: 'Nowak', email: 'ola@skeddy.test', job_title: 'Barber', active: true, is_admin: false, categories: [{ id: 1, name: 'Hair' }], permissions: [] }
const ivy: PanelEmployee = { ...ola, id: 'e2', name: 'Ivy', last_name: 'Brooks', active: false, categories: [] }
const owner: PanelEmployee = { ...ola, id: 'owner', name: 'Sam', last_name: 'Carter', is_admin: true }

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  addToast.mockReset()
  api.list.mockReset().mockReturnValue([ola, ivy, owner])
  api.reset.mockReset()
  api.me.mockReset()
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
  const wrapper = await mountSuspended(EmployeesPage, { attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

function button(label: string) {
  const found = [...document.body.querySelectorAll('button')].find(candidate => candidate.textContent?.trim() === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

describe('employees page', () => {
  it('lists active and inactive employees with their status', async () => {
    const wrapper = await mountPage()
    const rows = wrapper.findAll('tbody tr').map(row => row.text())
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Ola Nowak')
    expect(rows[0]).toContain('Hair')
    expect(rows[0]).toContain('Aktywny')
    expect(rows[1]).toContain('Nieaktywny')
  })

  it('says when the list cannot be loaded', async () => {
    api.list.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Nie udało się wczytać pracowników. Odśwież stronę.')
  })

  it('shows the password of a new employee once, then forgets it', async () => {
    const wrapper = await mountPage()
    button('Dodaj pracownika').click()
    await settle()
    expect(document.body.textContent).toContain('Nowy pracownik')

    wrapper.findComponent({ name: 'EmployeeForm' }).vm.$emit('saved', { employee: { ...ola, id: 'new', name: 'Ewa' }, password: 'k7mq-x3fa-29wd' })
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dodano: Ewa Nowak', color: 'success' }))
    expect(document.body.querySelector('[data-testid="one-time-password"]')?.textContent).toBe('k7mq-x3fa-29wd')
    expect(api.list).toHaveBeenCalledTimes(2)

    button('Gotowe').click()
    await settle()
    expect(document.body.textContent).not.toContain('k7mq-x3fa-29wd')
    expect(wrapper.findComponent({ name: 'OneTimePasswordModal' }).exists()).toBe(false)
    expect(api.me).not.toHaveBeenCalled()
  })

  it('reloads the panel access after the owner edits their own profile', async () => {
    // Deactivating their own profile takes away "Mój grafik", so the navigation must not keep offering it.
    usePanelAccess().value = { isAdmin: true, isEmployee: true, permissions: [] }
    api.me.mockReturnValue({ isAdmin: true, isEmployee: false, permissions: [] })
    const wrapper = await mountPage()
    ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Sam Carter')!.element as HTMLButtonElement).click()
    await settle()
    wrapper.findComponent({ name: 'EmployeeForm' }).vm.$emit('saved', { employee: { ...owner, active: false } })
    await settle()
    expect(usePanelAccess().value).toEqual({ isAdmin: true, isEmployee: false, permissions: [] })
  })

  it('keeps the access from the latest reload when an older one finishes last', async () => {
    const pending: ((value: unknown) => void)[] = []
    api.me.mockImplementation(() => new Promise((resolve) => {
      pending.push(resolve)
    }))
    const wrapper = await mountPage()
    for (const active of [false, true]) {
      ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Sam Carter')!.element as HTMLButtonElement).click()
      await settle()
      wrapper.findComponent({ name: 'EmployeeForm' }).vm.$emit('saved', { employee: { ...owner, active } })
      await settle()
    }
    pending[1]!({ isAdmin: true, isEmployee: true, permissions: [] })
    await settle()
    pending[0]!({ isAdmin: true, isEmployee: false, permissions: [] })
    await settle()
    expect(usePanelAccess().value).toEqual({ isAdmin: true, isEmployee: true, permissions: [] })
  })

  it('says so when the access cannot be reloaded after the owner edits their own profile', async () => {
    api.me.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountPage()
    ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Sam Carter')!.element as HTMLButtonElement).click()
    await settle()
    wrapper.findComponent({ name: 'EmployeeForm' }).vm.$emit('saved', { employee: owner })
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się odświeżyć panelu. Odśwież stronę.', color: 'error' }))
  })

  it('keeps the form open while it saves', async () => {
    const wrapper = await mountPage()
    button('Dodaj pracownika').click()
    await settle()
    wrapper.findComponent({ name: 'EmployeeForm' }).vm.$emit('update:saving', true)
    await settle()
    const close = document.body.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label]')!
    expect(close.disabled).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    expect(document.body.textContent).toContain('Nowy pracownik')
  })

  it('confirms a saved edit with a toast and no password', async () => {
    const wrapper = await mountPage()
    ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Ola Nowak')!.element as HTMLButtonElement).click()
    await settle()
    expect(document.body.textContent).toContain('Edycja: Ola Nowak')
    wrapper.findComponent({ name: 'EmployeeForm' }).vm.$emit('saved', { employee: ola })
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Zapisano zmiany: Ola Nowak' }))
    expect(wrapper.findComponent({ name: 'OneTimePasswordModal' }).exists()).toBe(false)
  })

  it('resets a password after confirmation and shows the new one', async () => {
    api.reset.mockReturnValue({ password: 'abcd-efgh-ijk9' })
    const wrapper = await mountPage()
    ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Ola Nowak')!.element as HTMLButtonElement).click()
    await settle()
    button('Zresetuj hasło').click()
    await settle()
    expect(document.body.textContent).toContain('Zresetować hasło: Ola Nowak?')
    expect(api.reset).not.toHaveBeenCalled()

    // The confirm dialog's button, not the one in the form behind it.
    const buttons = [...document.body.querySelectorAll('button')].filter(candidate => candidate.textContent?.trim() === 'Zresetuj hasło')
    buttons.at(-1)!.click()
    await settle()
    expect(api.reset).toHaveBeenCalledOnce()
    expect(document.body.querySelector('[data-testid="one-time-password"]')?.textContent).toBe('abcd-efgh-ijk9')
  })

  it('keeps the dialog open and shows a toast when the reset fails', async () => {
    api.reset.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountPage()
    ;(wrapper.findAll('button').find(candidate => candidate.attributes('aria-label') === 'Edytuj: Ola Nowak')!.element as HTMLButtonElement).click()
    await settle()
    button('Zresetuj hasło').click()
    await settle()
    ;[...document.body.querySelectorAll('button')].filter(candidate => candidate.textContent?.trim() === 'Zresetuj hasło').at(-1)!.click()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się zresetować hasła. Spróbuj ponownie.', color: 'error' }))
    expect(document.body.textContent).toContain('Zresetować hasło: Ola Nowak?')
  })
})
