import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OneTimePasswordModal from '~/components/OneTimePasswordModal.vue'
import PasswordChangeForm from '~/components/PasswordChangeForm.vue'

const { addToast, copyText, changePassword } = vi.hoisted(() => ({
  addToast: vi.fn(),
  copyText: vi.fn(),
  changePassword: vi.fn()
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
mockNuxtImport('copyText', () => copyText)
mockNuxtImport('authClient', () => ({ changePassword }))

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  addToast.mockReset()
  copyText.mockReset()
  changePassword.mockReset()
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

function button(label: string) {
  const found = [...document.body.querySelectorAll('button')].find(candidate => candidate.textContent?.trim() === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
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

  function shownPassword() {
    return document.body.querySelector('[data-testid="one-time-password"]')
  }

  it('shows the password as text that selects at once', async () => {
    await mountModal()
    expect(document.body.textContent).toContain('Hasło dla: Ola Nowak')
    expect(shownPassword()?.textContent).toBe('k7mq-x3fa-29wd')
    expect(shownPassword()?.classList).toContain('select-all')
  })

  it('copies the password from the click and confirms it on the button', async () => {
    copyText.mockResolvedValue(true)
    await mountModal()
    button('Kopiuj').click()
    expect(copyText).toHaveBeenCalledWith('k7mq-x3fa-29wd')
    await flushPromises()
    expect(button('Skopiowano')).toBeDefined()
    expect(addToast).not.toHaveBeenCalled()
  })

  it('asks to copy by hand when the browser refuses', async () => {
    copyText.mockResolvedValue(false)
    await mountModal()
    button('Kopiuj').click()
    await flushPromises()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się skopiować. Zaznacz hasło i skopiuj je ręcznie.', color: 'error' }))
  })

  it('closes with "Gotowe"', async () => {
    const wrapper = await mountModal()
    button('Gotowe').click()
    await flushPromises()
    expect(wrapper.props('open')).toBe(false)
  })
})

describe('PasswordChangeForm', () => {
  async function fill(current: string, next: string, repeat = next) {
    const wrapper = await mountSuspended(PasswordChangeForm)
    mounted.push(wrapper)
    const inputs = wrapper.findAll('input[type="password"]')
    await inputs[0]!.setValue(current)
    await inputs[1]!.setValue(next)
    await inputs[2]!.setValue(repeat)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    return wrapper
  }

  it('changes the password, ends other sessions and reports success', async () => {
    changePassword.mockResolvedValue({ data: {}, error: null })
    const wrapper = await fill('k7mq-x3fa-29wd', 'own-password-1')
    expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'k7mq-x3fa-29wd', newPassword: 'own-password-1', revokeOtherSessions: true })
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it.each([
    ['a short password', 'short', 'short', 'Hasło musi mieć co najmniej 8 znaków'],
    ['a too long password', 'a'.repeat(129), 'a'.repeat(129), 'Hasło może mieć najwyżej 128 znaków'],
    ['the current password', 'k7mq-x3fa-29wd', 'k7mq-x3fa-29wd', 'Nowe hasło musi się różnić od obecnego'],
    ['a different repetition', 'own-password-1', 'own-password-2', 'Hasła się różnią']
  ])('rejects %s before sending', async (_, next, repeat, message) => {
    const wrapper = await fill('k7mq-x3fa-29wd', next, repeat)
    expect(wrapper.text()).toContain(message)
    expect(changePassword).not.toHaveBeenCalled()
  })

  it.each([
    ['a wrong current password', () => changePassword.mockResolvedValue({ data: null, error: { status: 400, code: 'INVALID_PASSWORD' } }), 'Obecne hasło jest nieprawidłowe'],
    ['a server error', () => changePassword.mockResolvedValue({ data: null, error: { status: 500 } }), 'Nie udało się zmienić hasła. Spróbuj ponownie.'],
    ['a network failure', () => changePassword.mockRejectedValue(new TypeError('Failed to fetch')), 'Nie udało się zmienić hasła. Spróbuj ponownie.']
  ])('explains %s', async (_, arrange, message) => {
    arrange()
    const wrapper = await fill('k7mq-x3fa-29wd', 'own-password-1')
    expect(wrapper.get('[role="alert"]').text()).toBe(message)
    expect(wrapper.emitted('changed')).toBeUndefined()
  })
})
