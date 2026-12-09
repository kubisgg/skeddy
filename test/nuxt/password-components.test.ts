import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CopyButton from '~/components/CopyButton.vue'
import NewPasswordForm from '~/components/NewPasswordForm.vue'
import OneTimePasswordModal from '~/components/OneTimePasswordModal.vue'
import { readJsonBody } from './support/endpoint'

const { addToast, copyText, setPassword } = vi.hoisted(() => ({
  addToast: vi.fn(),
  copyText: vi.fn(),
  setPassword: vi.fn()
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
mockNuxtImport('copyText', () => copyText)
registerEndpoint('/api/panel/password', { method: 'POST', handler: async event => setPassword(await readJsonBody(event)) })

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  addToast.mockReset()
  copyText.mockReset()
  setPassword.mockReset()
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  vi.useRealTimers()
})

function button(label: string) {
  const found = [...document.body.querySelectorAll('button')].find(candidate => (candidate.textContent?.trim() || candidate.getAttribute('aria-label')) === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

// The request goes through a real fetch to the registered endpoint, which takes more than one tick.
async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 50))
  await flushPromises()
}

describe('OneTimePasswordModal', () => {
  async function mountModal() {
    const wrapper = await mountSuspended(OneTimePasswordModal, {
      props: { 'employeeName': 'Ola Nowak', 'password': 'k7mq-x3fa-29wd', 'open': true, 'onUpdate:open': (open: boolean) => wrapper.setProps({ open }) },
      attachTo: document.body
    })
    mounted.push(wrapper)
    await flushPromises()
    return wrapper
  }

  it('shows the password as text that selects at once, with a copy button', async () => {
    await mountModal()
    const shown = document.body.querySelector('[data-testid="one-time-password"]')
    expect(document.body.textContent).toContain('Hasło dla: Ola Nowak')
    expect(shown?.textContent).toBe('k7mq-x3fa-29wd')
    expect(shown?.classList).toContain('select-all')
    expect(button('Kopiuj hasło')).toBeDefined()
  })

  it('closes with "Gotowe" and reports when the closing animation is over', async () => {
    const wrapper = await mountModal()
    button('Gotowe').click()
    await flushPromises()
    expect(wrapper.props('open')).toBe(false)
    await vi.waitFor(() => expect(wrapper.emitted('closed')).toHaveLength(1))
  })
})

describe('CopyButton', () => {
  async function mountButton() {
    const wrapper = await mountSuspended(CopyButton, { props: { text: 'k7mq-x3fa-29wd', label: 'Kopiuj hasło', copiedLabel: 'Skopiowano hasło', failureMessage: 'Skopiuj ręcznie.' } })
    mounted.push(wrapper)
    return wrapper
  }

  it('copies from the click, confirms it and turns back into a copy button after 3 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    copyText.mockResolvedValue(true)
    const wrapper = await mountButton()
    await wrapper.get('button').trigger('click')
    expect(copyText).toHaveBeenCalledWith('k7mq-x3fa-29wd')
    await flushPromises()
    expect(wrapper.get('button').attributes('aria-label')).toBe('Skopiowano hasło')

    await vi.advanceTimersByTimeAsync(2999)
    expect(wrapper.get('button').attributes('aria-label')).toBe('Skopiowano hasło')
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.get('button').attributes('aria-label')).toBe('Kopiuj hasło')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('starts the 3 seconds again on another click', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    copyText.mockResolvedValue(true)
    const wrapper = await mountButton()
    await wrapper.get('button').trigger('click')
    await vi.advanceTimersByTimeAsync(2000)
    await wrapper.get('button').trigger('click')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.get('button').attributes('aria-label')).toBe('Skopiowano hasło')
  })

  it('resets when the text changes', async () => {
    copyText.mockResolvedValue(true)
    const wrapper = await mountButton()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    await wrapper.setProps({ text: 'abcd-efgh-ijk9' })
    expect(wrapper.get('button').attributes('aria-label')).toBe('Kopiuj hasło')
  })

  it('asks to copy by hand when the browser refuses', async () => {
    copyText.mockResolvedValue(false)
    const wrapper = await mountButton()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Skopiuj ręcznie.', color: 'error' }))
    expect(wrapper.get('button').attributes('aria-label')).toBe('Kopiuj hasło')
  })
})

describe('NewPasswordForm', () => {
  async function fill(next: string, repeat = next) {
    const wrapper = await mountSuspended(NewPasswordForm)
    mounted.push(wrapper)
    const inputs = wrapper.findAll('input[type="password"]')
    expect(inputs).toHaveLength(2)
    await inputs[0]!.setValue(next)
    await inputs[1]!.setValue(repeat)
    await wrapper.get('form').trigger('submit')
    await settle()
    return wrapper
  }

  it('sets the new password and reports success', async () => {
    setPassword.mockReturnValue(null)
    const wrapper = await fill('own-password-1')
    expect(setPassword).toHaveBeenCalledWith({ new_password: 'own-password-1' })
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it.each([
    ['a short password', 'short', 'short', 'Hasło musi mieć co najmniej 8 znaków'],
    ['a too long password', 'a'.repeat(129), 'a'.repeat(129), 'Hasło może mieć najwyżej 128 znaków'],
    ['a different repetition', 'own-password-1', 'own-password-2', 'Hasła się różnią']
  ])('rejects %s before sending', async (_, next, repeat, message) => {
    const wrapper = await fill(next, repeat)
    expect(wrapper.text()).toContain(message)
    expect(setPassword).not.toHaveBeenCalled()
  })

  it.each([
    ['the temporary password', () => {
      throw createError({ statusCode: 400, data: { code: 'SAME_PASSWORD' } })
    }, 'Nowe hasło musi się różnić od tymczasowego'],
    ['a server error', () => {
      throw createError({ statusCode: 500 })
    }, 'Nie udało się ustawić hasła. Spróbuj ponownie.']
  ])('explains %s below the form', async (_, respond, message) => {
    setPassword.mockImplementation(respond)
    const wrapper = await fill('own-password-1')
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toBe(message)
    // Positioned below the form like on the login page, so the button does not move.
    expect(alert.classes()).toEqual(expect.arrayContaining(['absolute', 'top-full']))
    expect(wrapper.emitted('changed')).toBeUndefined()
  })
})
