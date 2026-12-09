import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginForm from '~/components/LoginForm.vue'

const { signInEmail, signOut, navigateTo } = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  signOut: vi.fn(),
  navigateTo: vi.fn()
}))

mockNuxtImport('authClient', () => ({ signIn: { email: signInEmail } }))
mockNuxtImport('signOut', () => signOut)
mockNuxtImport('navigateTo', () => navigateTo)

function signedIn(role: string) {
  return { data: { user: { role } }, error: null }
}

async function submit(email = 'admin@skeddy.local', password = 'ZAQ!2wsx') {
  const wrapper = await mountSuspended(LoginForm)
  await wrapper.get('input[type="email"]').setValue(email)
  await wrapper.get('input[type="password"]').setValue(password)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  return wrapper
}

function alertText(wrapper: Awaited<ReturnType<typeof submit>>) {
  return wrapper.find('[role="alert"]').exists() ? wrapper.get('[role="alert"]').text() : null
}

beforeEach(() => {
  signInEmail.mockReset()
  signOut.mockReset()
  navigateTo.mockReset()
})

describe('LoginForm', () => {
  it('signs an admin in with the typed credentials and opens the panel', async () => {
    signInEmail.mockResolvedValue(signedIn('admin'))
    const wrapper = await submit('ola@skeddy.test', 'secret-pass')
    expect(signInEmail).toHaveBeenCalledWith({ email: 'ola@skeddy.test', password: 'secret-pass' })
    expect(navigateTo).toHaveBeenCalledWith('/panel')
    expect(signOut).not.toHaveBeenCalled()
    expect(alertText(wrapper)).toBeNull()
  })

  it('shows no alert before the first attempt', async () => {
    const wrapper = await mountSuspended(LoginForm)
    expect(alertText(wrapper)).toBeNull()
  })

  it('explains a wrong email or password', async () => {
    signInEmail.mockResolvedValue({ data: null, error: { status: 401 } })
    const wrapper = await submit()
    expect(alertText(wrapper)).toBe('Nieprawidłowy email lub hasło')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('shows a retry message for other server errors', async () => {
    signInEmail.mockResolvedValue({ data: null, error: { status: 500 } })
    const wrapper = await submit()
    expect(alertText(wrapper)).toBe('Nie udało się zalogować. Spróbuj ponownie.')
  })

  it('shows a retry message when the network is down and unlocks the button', async () => {
    signInEmail.mockRejectedValue(new TypeError('Failed to fetch'))
    const wrapper = await submit()
    expect(alertText(wrapper)).toBe('Nie udało się zalogować. Spróbuj ponownie.')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('signs a non-admin account out again and says it has no access', async () => {
    signInEmail.mockResolvedValue(signedIn('user'))
    signOut.mockResolvedValue(undefined)
    const wrapper = await submit()
    expect(signOut).toHaveBeenCalledOnce()
    expect(navigateTo).not.toHaveBeenCalled()
    expect(alertText(wrapper)).toBe('To konto nie ma dostępu do panelu')
  })

  it('reports a failure when the non-admin session cannot be closed', async () => {
    signInEmail.mockResolvedValue(signedIn('user'))
    signOut.mockRejectedValue(new Error('Sign-out failed with status 500'))
    const wrapper = await submit()
    expect(alertText(wrapper)).toBe('Nie udało się zalogować. Spróbuj ponownie.')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('keeps the previous message while a new attempt is in flight', async () => {
    signInEmail.mockResolvedValueOnce({ data: null, error: { status: 401 } })
    const wrapper = await submit()
    let finish!: (value: unknown) => void
    signInEmail.mockReturnValueOnce(new Promise(resolve => (finish = resolve)))

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(alertText(wrapper)).toBe('Nieprawidłowy email lub hasło')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()

    finish({ data: null, error: { status: 500 } })
    await flushPromises()
    expect(alertText(wrapper)).toBe('Nie udało się zalogować. Spróbuj ponownie.')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})
