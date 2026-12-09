import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EmployeeForm from '~/components/EmployeeForm.vue'
import type { PanelEmployee } from '~~/server/utils/employees'
import { readJsonBody } from './support/endpoint'

const { addToast, api } = vi.hoisted(() => ({
  addToast: vi.fn(),
  api: { create: vi.fn(), update: vi.fn() }
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
registerEndpoint('/api/panel/employees', { method: 'POST', handler: async event => api.create(await readJsonBody(event)) })
registerEndpoint('/api/panel/employees/e1', { method: 'PATCH', handler: async event => api.update(await readJsonBody(event)) })

const categories = [{ id: 1, name: 'Beard' }, { id: 2, name: 'Hair' }]
const employee: PanelEmployee = {
  id: 'e1',
  name: 'Ola',
  last_name: 'Nowak',
  email: 'ola@skeddy.test',
  job_title: 'Barber',
  active: true,
  is_admin: false,
  categories: [{ id: 2, name: 'Hair' }],
  permissions: ['bookings']
}

beforeEach(() => {
  addToast.mockReset()
  api.create.mockReset()
  api.update.mockReset()
})

const mounted: { unmount: () => void }[] = []
afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function mountForm(props: Partial<InstanceType<typeof EmployeeForm>['$props']> = {}) {
  const wrapper = await mountSuspended(EmployeeForm, { props: { categories, ...props }, attachTo: document.body })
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

describe('EmployeeForm', () => {
  // The page keeps the modal open meanwhile; cancelling would unmount the form and lose the response.
  it('cannot be cancelled while saving', async () => {
    let respond!: (value: PanelEmployee) => void
    api.update.mockReturnValue(new Promise((resolve) => {
      respond = resolve
    }))
    const wrapper = await mountForm({ employee })
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.emitted('update:saving')).toEqual([[true]])
    expect(button('Anuluj').disabled).toBe(true)

    respond(employee)
    await settle()
    expect(wrapper.emitted('update:saving')).toEqual([[true], [false]])
    expect(button('Anuluj').disabled).toBe(false)
  })

  it('creates an employee and passes on the one-time password', async () => {
    api.create.mockReturnValue({ employee: { ...employee, id: 'new' }, password: 'k7mq-x3fa-29wd' })
    const wrapper = await mountForm()
    const inputs = wrapper.findAll('input:not([type="checkbox"]):not([role="switch"])')
    await inputs[0]!.setValue('Ewa')
    await inputs[1]!.setValue('Lis')
    await inputs[2]!.setValue('ewa@skeddy.test')
    await inputs[3]!.setValue('Colorist')
    await wrapper.findAll('input[type="checkbox"], button[role="checkbox"]')[0]!.trigger('click')
    await submit(wrapper)

    expect(api.create).toHaveBeenCalledWith({ name: 'Ewa', last_name: 'Lis', email: 'ewa@skeddy.test', job_title: 'Colorist', category_ids: [], active: true, permissions: ['services'] })
    expect(wrapper.emitted('saved')).toEqual([[{ employee: { ...employee, id: 'new' }, password: 'k7mq-x3fa-29wd' }]])
    expect(document.body.textContent).not.toContain('Zresetuj hasło')
  })

  it('shows Polish messages from the shared rules and sends nothing', async () => {
    const wrapper = await mountForm()
    await wrapper.findAll('input')[2]!.setValue('ewa@')
    await submit(wrapper)
    expect(wrapper.text()).toContain('Podaj imię')
    expect(wrapper.text()).toContain('Podaj nazwisko')
    expect(wrapper.text()).toContain('Podaj poprawny adres e-mail')
    expect(wrapper.text()).toContain('Podaj stanowisko')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('limits the length of text fields', async () => {
    const wrapper = await mountForm({ employee: { ...employee, job_title: 'x'.repeat(81) } })
    await submit(wrapper)
    expect(wrapper.text()).toContain('Maksymalnie 80 znaków')
  })

  it('saves changes of an existing employee', async () => {
    api.update.mockReturnValue({ ...employee, job_title: 'Senior barber' })
    const wrapper = await mountForm({ employee })
    await wrapper.findAll('input')[3]!.setValue('Senior barber')
    await submit(wrapper)
    expect(api.update).toHaveBeenCalledWith({ name: 'Ola', last_name: 'Nowak', email: 'ola@skeddy.test', job_title: 'Senior barber', category_ids: [2], active: true, permissions: ['bookings'] })
    expect(wrapper.emitted('saved')).toEqual([[{ employee: { ...employee, job_title: 'Senior barber' } }]])
  })

  it('asks before deactivating and sends the change only after confirmation', async () => {
    api.update.mockReturnValue({ ...employee, active: false })
    const wrapper = await mountForm({ employee })
    await wrapper.get('button[role="switch"]').trigger('click')
    await submit(wrapper)
    expect(api.update).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Dezaktywować: Ola Nowak?')
    expect(document.body.textContent).toContain('Konto zostanie zablokowane')

    button('Dezaktywuj').click()
    await settle()
    expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ active: false }))
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('does not mention blocking the account when deactivating the owner', async () => {
    const wrapper = await mountForm({ employee: { ...employee, is_admin: true }, isSelf: true })
    await wrapper.get('button[role="switch"]').trigger('click')
    await submit(wrapper)
    expect(document.body.textContent).toContain('nie będzie przyjmować nowych rezerwacji')
    expect(document.body.textContent).not.toContain('Konto zostanie zablokowane')
  })

  it('marks the email field when another account uses it', async () => {
    api.update.mockImplementation(() => {
      throw createError({ statusCode: 409 })
    })
    const wrapper = await mountForm({ employee })
    await submit(wrapper)
    expect(wrapper.text()).toContain('Ten adres e-mail ma już inne konto')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('shows a toast for other errors', async () => {
    api.update.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mountForm({ employee })
    await submit(wrapper)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error' }))
    expect(wrapper.emitted('saved')).toBeUndefined()
  })

  it('offers a password reset for other employees only', async () => {
    const wrapper = await mountForm({ employee })
    button('Zresetuj hasło').click()
    expect(wrapper.emitted('resetPassword')).toHaveLength(1)
    mounted.splice(0).forEach(entry => entry.unmount())

    await mountForm({ employee, isSelf: true })
    expect(document.body.textContent).not.toContain('Zresetuj hasło')
  })

  it('hides the permissions of the owner, who has them all', async () => {
    const wrapper = await mountForm({ employee: { ...employee, is_admin: true } })
    expect(wrapper.text()).not.toContain('Uprawnienia')
  })

  it('can be cancelled', async () => {
    const wrapper = await mountForm()
    button('Anuluj').click()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})
