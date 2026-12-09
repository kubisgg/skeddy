import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import App from '~/app.vue'
import AppHeader from '~/components/AppHeader.vue'
import DefaultLayout from '~/layouts/default.vue'
import IndexPage from '~/pages/index.vue'
import LoginPage from '~/pages/login.vue'

const publicEmployees = vi.hoisted(() => ({ respond: (): unknown => [] }))
registerEndpoint('/api/employees', () => publicEmployees.respond())

describe('salon page', () => {
  it('shows the salon, its active services and employees', async () => {
    publicEmployees.respond = () => [{ id: 'm', name: 'Marek', last_name: 'Zieliński', job_title: 'Barber', rating_average: 4, rating_count: 2, categories: [], work_hours: [], schedule_overrides: [] }]
    const wrapper = await mountSuspended(IndexPage)
    expect(wrapper.get('h1').text()).toBe('Barber Odra')
    expect(wrapper.text()).toContain('Barber, ul. Wyspowa 3, Wrocław')
    expect(wrapper.text()).toContain('9 usług')
    expect(wrapper.text()).not.toContain('Koloryzacja brody')
    expect(wrapper.text()).toContain('Marek Zieliński')
    await vi.waitFor(() => expect(document.title).toBe('Barber Odra | Skeddy'))
  })

  it('still shows the offer when the employees cannot be loaded', async () => {
    publicEmployees.respond = () => {
      throw createError({ statusCode: 500 })
    }
    // The first test's response stays cached under the same useFetch key.
    clearNuxtData()
    const wrapper = await mountSuspended(IndexPage)
    expect(wrapper.text()).toContain('9 usług')
    expect(wrapper.text()).toContain('Nie udało się wczytać pracowników.')
  })
})

describe('login page', () => {
  it('shows the form and links back to the salon', async () => {
    const wrapper = await mountSuspended(LoginPage)
    expect(wrapper.get('h1').text()).toBe('Dobrze cię widzieć z powrotem')
    expect(wrapper.find('form input[type="password"]').exists()).toBe(true)
    expect(wrapper.findAll('a[href="/"]').map(link => link.text())).toEqual(['skeddy', 'Wróć do strony salonu'])
    await vi.waitFor(() => expect(document.title).toBe('Logowanie · Skeddy'))
  })
})

describe('default layout', () => {
  it('puts the header with the login link above the page', async () => {
    const wrapper = await mountSuspended(DefaultLayout, { slots: { default: () => h('main', 'Strona') } })
    expect(wrapper.get('a[href="/login"]').text()).toBe('Zaloguj się')
    expect(wrapper.get('main').text()).toBe('Strona')
  })

  it('links the logo to the salon page', async () => {
    const wrapper = await mountSuspended(AppHeader)
    expect(wrapper.get('a[href="/"]').text()).toBe('skeddy')
  })
})

describe('app', () => {
  it('renders the current page inside its layout', async () => {
    const wrapper = await mountSuspended(App, { route: '/' })
    expect(wrapper.get('h1').text()).toBe('Barber Odra')
    expect(wrapper.find('a[href="/login"]').exists()).toBe(true)
  })
})
