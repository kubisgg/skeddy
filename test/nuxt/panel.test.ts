import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h, ref } from 'vue'
import PanelLayout from '~/layouts/panel.vue'
import PanelPage from '~/pages/panel/index.vue'

const { signOut, navigateTo, addToast } = vi.hoisted(() => ({
  signOut: vi.fn(),
  navigateTo: vi.fn(),
  addToast: vi.fn()
}))

mockNuxtImport('authClient', () => ({
  useSession: () => ref({ data: { user: { name: 'Anna', last_name: 'Nowak' } } })
}))
mockNuxtImport('signOut', () => signOut)
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useToast', () => () => ({ add: addToast }))

beforeEach(() => {
  signOut.mockReset()
  navigateTo.mockReset()
  addToast.mockReset()
})

async function mountLayout() {
  return await mountSuspended(PanelLayout, { slots: { default: () => h('p', { id: 'content' }, 'Treść panelu') } })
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
    expect(wrapper.get('a[href="/"]').text()).toBe('skeddy')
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

describe('panel page', () => {
  it('greets the admin by first name', async () => {
    const wrapper = await mountSuspended(PanelPage)
    expect(wrapper.get('h1').text()).toBe('Panel administratora')
    expect(wrapper.text()).toContain('Witaj, Anna.')
    expect(wrapper.text()).toContain('Tu będzie dashboard')
  })
})
