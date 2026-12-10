import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h, ref } from 'vue'
import BareLayout from '~/layouts/panel-bare.vue'
import PanelLayout from '~/layouts/panel.vue'
import PanelPage from '~/pages/panel/index.vue'
import PasswordRequiredPage from '~/pages/panel/password-required.vue'

const { signOut, navigateTo, addToast } = vi.hoisted(() => ({
  signOut: vi.fn(),
  navigateTo: vi.fn(),
  addToast: vi.fn()
}))

mockNuxtImport('authClient', () => ({
  useSession: () => ref({ data: { user: { id: 'u1', name: 'Anna', last_name: 'Nowak' } } })
}))
mockNuxtImport('signOut', () => signOut)
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useToast', () => () => ({ add: addToast }))

const admin = { isAdmin: true, isEmployee: true, permissions: ['services', 'bookings', 'schedules'] as const }
const employee = { isAdmin: false, isEmployee: true, permissions: [] }

beforeEach(() => {
  signOut.mockReset()
  navigateTo.mockReset()
  addToast.mockReset()
  usePanelAccess().value = employee
})

async function mountLayout(layout = PanelLayout) {
  return await mountSuspended(layout, { slots: { default: () => h('p', { id: 'content' }, 'Treść panelu') } })
}

function logOutButton(wrapper: Awaited<ReturnType<typeof mountLayout>>) {
  const button = wrapper.findAll('button').find(candidate => candidate.text() === 'Wyloguj')
  if (!button) throw new Error('No "Wyloguj" button')
  return button
}

describe('panel layout', () => {
  it('shows the full name and the page content', async () => {
    const wrapper = await mountLayout()
    expect(wrapper.text()).toContain('Anna Nowak')
    expect(wrapper.get('#content').text()).toBe('Treść panelu')
    expect(wrapper.get('a[href="/panel"]').text()).toBe('skeddy')
    expect(wrapper.get('a[href="/"]').text()).toBe('Strona salonu')
  })

  function links(wrapper: Awaited<ReturnType<typeof mountLayout>>) {
    return wrapper.get('nav').findAll('a, [data-slot="label"]').map(item => item.text())
  }

  it('gives an admin with a profile their schedule, then the salon links under a heading', async () => {
    usePanelAccess().value = { ...admin, permissions: [...admin.permissions] }
    expect(links(await mountLayout())).toEqual(['Mój grafik', 'Salon', 'Pracownicy', 'Usługi', 'Grafiki', 'Ustawienia'])
  })

  it('gives an admin without a profile only the salon links, without a heading', async () => {
    usePanelAccess().value = { ...admin, isEmployee: false, permissions: [...admin.permissions] }
    expect(links(await mountLayout())).toEqual(['Pracownicy', 'Usługi', 'Grafiki', 'Ustawienia'])
  })

  it('gives an employee with the schedules permission the schedule editor', async () => {
    usePanelAccess().value = { ...employee, permissions: ['schedules'] }
    expect(links(await mountLayout())).toEqual(['Mój grafik', 'Salon', 'Grafiki'])
  })

  it('gives other staff only their own schedule', async () => {
    expect(links(await mountLayout())).toEqual(['Mój grafik'])
  })

  it('gives an employee with the services permission the services editor', async () => {
    usePanelAccess().value = { ...employee, permissions: ['services'] }
    expect(links(await mountLayout())).toEqual(['Mój grafik', 'Salon', 'Usługi'])
  })

  it('goes to /login after signing out', async () => {
    signOut.mockResolvedValue(undefined)
    const wrapper = await mountLayout()
    await logOutButton(wrapper).trigger('click')
    await flushPromises()
    expect(signOut).toHaveBeenCalledOnce()
    expect(navigateTo).toHaveBeenCalledWith('/login')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('stays in the panel and shows a toast when signing out fails', async () => {
    signOut.mockRejectedValue(new Error('Sign-out failed with status 403'))
    const wrapper = await mountLayout()
    await logOutButton(wrapper).trigger('click')
    await flushPromises()
    expect(navigateTo).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się wylogować. Spróbuj ponownie.', color: 'error' }))
  })
})

describe('bare panel layout', () => {
  it('offers only signing out next to the page', async () => {
    usePanelAccess().value = { ...admin, permissions: [...admin.permissions] }
    const wrapper = await mountLayout(BareLayout)
    expect(wrapper.get('#content').text()).toBe('Treść panelu')
    expect(wrapper.findAll('a')).toHaveLength(0)
    expect(wrapper.findAll('button').map(button => button.text())).toEqual(['Wyloguj'])
    // The page brings its own h1, so the logo must not render as one.
    expect(wrapper.findAll('h1')).toHaveLength(0)
  })
})

describe('panel page', () => {
  it('greets the staff member and shows the sections they can open', async () => {
    usePanelAccess().value = { ...admin, permissions: [...admin.permissions] }
    const wrapper = await mountSuspended(PanelPage)
    expect(wrapper.get('h1').text()).toBe('Panel')
    expect(wrapper.text()).toContain('Witaj, Anna.')
    expect(wrapper.findAll('a').map(link => link.attributes('aria-label'))).toEqual(['Mój grafik', 'Pracownicy', 'Usługi', 'Grafiki', 'Ustawienia salonu'])
  })

  it('shows only the services section to staff with that permission', async () => {
    usePanelAccess().value = { ...employee, permissions: ['services'] }
    const wrapper = await mountSuspended(PanelPage)
    expect(wrapper.find('a[href="/panel/employees"]').exists()).toBe(false)
    expect(wrapper.get('a[href="/panel/services"]').attributes('aria-label')).toBe('Usługi')
  })

  it.each([['staff without sections', { ...employee, isEmployee: false }], ['unknown access', null]])('shows an empty state for %s', async (_, access) => {
    usePanelAccess().value = access
    const wrapper = await mountSuspended(PanelPage)
    expect(wrapper.find('a[href="/panel/employees"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Na razie nic tu nie ma')
  })
})

describe('password required page', () => {
  it('asks for a new password and opens the panel once it is changed', async () => {
    const wrapper = await mountSuspended(PasswordRequiredPage)
    expect(wrapper.get('h1').text()).toBe('Ustaw nowe hasło, aby kontynuować')
    expect(wrapper.text()).not.toContain('tymczasowe')
    wrapper.findComponent({ name: 'NewPasswordForm' }).vm.$emit('changed')
    await flushPromises()
    expect(navigateTo).toHaveBeenCalledWith('/panel')
  })
})
