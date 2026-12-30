import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DateField from '~/components/DateField.vue'
import OverrideForm from '~/components/OverrideForm.vue'
import TimeField from '~/components/TimeField.vue'
import WeekHoursEditor from '~/components/WeekHoursEditor.vue'
import MySchedulePage from '~/pages/panel/my-schedule.vue'
import SchedulesPage from '~/pages/panel/schedules.vue'
import VisitBreakForm from '~/components/VisitBreakForm.vue'
import SettingsPage from '~/pages/panel/settings.vue'
import type { EmployeeSchedule } from '~~/server/utils/schedules'
import { readJsonBody } from './support/endpoint'

const { addToast, api } = vi.hoisted(() => ({
  addToast: vi.fn(),
  api: {
    openingHours: vi.fn(),
    saveOpeningHours: vi.fn(),
    visitBreak: vi.fn(),
    saveVisitBreak: vi.fn(),
    employees: vi.fn(),
    schedule: vi.fn(),
    saveWeek: vi.fn(),
    addOverride: vi.fn(),
    deleteOverride: vi.fn(),
    mySchedule: vi.fn()
  }
}))

mockNuxtImport('useToast', () => () => ({ add: addToast }))
registerEndpoint('/api/opening-hours', () => api.openingHours())
registerEndpoint('/api/panel/settings/opening-hours', { method: 'PUT', handler: async event => api.saveOpeningHours(await readJsonBody(event)) })
registerEndpoint('/api/panel/settings/visit-break', { method: 'GET', handler: () => api.visitBreak() })
registerEndpoint('/api/panel/settings/visit-break', { method: 'PUT', handler: async event => api.saveVisitBreak(await readJsonBody(event)) })
registerEndpoint('/api/panel/schedules', () => api.employees())
registerEndpoint('/api/panel/schedules/e1', () => api.schedule('e1'))
registerEndpoint('/api/panel/schedules/e2', () => api.schedule('e2'))
registerEndpoint('/api/panel/schedules/e1/work-hours', { method: 'PUT', handler: async event => api.saveWeek(await readJsonBody(event)) })
registerEndpoint('/api/panel/schedules/e1/overrides', { method: 'POST', handler: async event => api.addOverride(await readJsonBody(event)) })
registerEndpoint('/api/panel/schedules/e1/overrides/2030-01-08', { method: 'DELETE', handler: () => api.deleteOverride() })
registerEndpoint('/api/panel/my-schedule', () => api.mySchedule())

// Monday to Friday 10–20, Saturday 9–16, Sunday closed.
const openingHours = [
  ...[0, 1, 2, 3, 4].map(weekday => ({ weekday, start_time: '10:00', end_time: '20:00' })),
  { weekday: 5, start_time: '09:00', end_time: '16:00' }
]

function schedule(id = 'e1', changes: Partial<EmployeeSchedule> = {}): EmployeeSchedule {
  return {
    employee: { id, name: id === 'e1' ? 'Oliver' : 'Ivy', last_name: 'Bennett', active: id === 'e1' },
    work_hours: [
      { weekday: 0, start_time: '12:00', end_time: '18:00' },
      { weekday: 5, start_time: '12:00', end_time: '20:00' },
      { weekday: 6, start_time: '10:00', end_time: '14:00' }
    ],
    schedule_overrides: [{ date: '2030-01-08', start_time: null, end_time: null }, { date: '2030-01-09', start_time: '10:00', end_time: '14:00' }],
    ...changes
  }
}

const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  addToast.mockReset()
  for (const handler of Object.values(api)) handler.mockReset()
  api.openingHours.mockReturnValue(openingHours)
  api.visitBreak.mockReturnValue({ visit_break_minutes: 10 })
  api.employees.mockReturnValue([{ id: 'e1', name: 'Oliver', last_name: 'Bennett', active: true }, { id: 'e2', name: 'Ivy', last_name: 'Brooks', active: false }])
  api.schedule.mockImplementation((id: string) => schedule(id))
  clearNuxtData()
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  vi.useRealTimers()
})

async function mount(component: unknown, props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(component as never, { props: props as never, attachTo: document.body })
  mounted.push(wrapper)
  return wrapper as VueWrapper
}

async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 50))
  await flushPromises()
}

function rows(wrapper: VueWrapper) {
  return wrapper.findAll('li').map(row => row.text())
}

async function setTime(wrapper: VueWrapper, label: string, value: string) {
  const field = wrapper.findAllComponents(TimeField).find(candidate => candidate.vm.$attrs['aria-label'] === label)
  if (!field) throw new Error(`No "${label}" field`)
  field.vm.$emit('update:modelValue', value)
  await flushPromises()
}

function button(label: string) {
  const found = [...document.body.querySelectorAll('button')].find(candidate => candidate.textContent?.trim() === label || candidate.getAttribute('aria-label') === label)
  if (!found) throw new Error(`No "${label}" button`)
  return found
}

describe('WeekHoursEditor', () => {
  it('warns about hours outside the opening hours and on closed days, but still saves them', async () => {
    const wrapper = await mount(WeekHoursEditor, { hours: schedule().work_hours, openingHours, openLabel: 'Pracuje', closedLabel: 'Wolne' })
    const [monday, tuesday, , , , saturday, sunday] = rows(wrapper)
    expect(monday).not.toContain('Salon')
    expect(tuesday).toContain('Wolne')
    expect(saturday).toContain('Salon otwarty 09:00 – 16:00')
    expect(sunday).toContain('Salon zamknięty')

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.emitted('save')).toEqual([[[
      { start_time: '12:00', end_time: '18:00' }, null, null, null, null,
      { start_time: '12:00', end_time: '20:00' }, { start_time: '10:00', end_time: '14:00' }
    ]]])
  })

  it('starts a day switched on from the opening hours and refuses an end before the start', async () => {
    const wrapper = await mount(WeekHoursEditor, { hours: [], openingHours, openLabel: 'Pracuje', closedLabel: 'Wolne' })
    await wrapper.get('[aria-label="Sobota: pracuje"]').trigger('click')
    expect(wrapper.findAllComponents(TimeField).map(field => field.props('modelValue'))).toEqual(['09:00', '16:00'])

    await setTime(wrapper, 'Sobota, do', '08:00')
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('Koniec musi być po początku')
    expect(wrapper.emitted('save')).toBeUndefined()

    await setTime(wrapper, 'Sobota, do', '')
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('Podaj obie godziny')
  })

  it('locks the fields while the week is being saved, so no edit is lost when the saved week comes back', async () => {
    const wrapper = await mount(WeekHoursEditor, { hours: schedule().work_hours, openingHours, openLabel: 'Pracuje', closedLabel: 'Wolne', saving: true })
    expect(wrapper.get('[aria-label="Wtorek: pracuje"]').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ saving: false })
    expect(wrapper.get('[aria-label="Wtorek: pracuje"]').attributes('disabled')).toBeUndefined()
  })

  it('shows no warnings without opening hours, as in the salon settings', async () => {
    const wrapper = await mount(WeekHoursEditor, { hours: schedule().work_hours, openLabel: 'Otwarte', closedLabel: 'Zamknięte' })
    expect(wrapper.text()).not.toContain('Salon zamknięty')
    expect(rows(wrapper)[1]).toContain('Zamknięte')
  })
})

describe('OverrideForm', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T10:00:00Z'))
  })

  it('warns about other hours on a day the salon is closed, and adds the override', async () => {
    api.addOverride.mockImplementation((body: unknown) => schedule('e1', { schedule_overrides: [body as EmployeeSchedule['schedule_overrides'][number]] }))
    const wrapper = await mount(OverrideForm, { employeeId: 'e1', openingHours })
    wrapper.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-13')
    await flushPromises()
    expect(wrapper.text()).toContain('Salon zamknięty')

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(api.addOverride).toHaveBeenCalledWith({ date: '2030-01-13', start_time: '10:00', end_time: '18:00' })
    expect(wrapper.emitted('saved')![0]![0]).toMatchObject({ schedule_overrides: [{ date: '2030-01-13' }] })
  })

  it('saves a day off without times and names a taken date', async () => {
    api.addOverride.mockImplementation(() => {
      throw createError({ statusCode: 409 })
    })
    const wrapper = await mount(OverrideForm, { employeeId: 'e1', openingHours })
    wrapper.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-08')
    await wrapper.findAll('[role="radio"]').find(radio => radio.attributes('value') === 'off')!.trigger('click')
    expect(wrapper.findAllComponents(TimeField)).toHaveLength(0)

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(api.addOverride).toHaveBeenCalledWith({ date: '2030-01-08', start_time: null, end_time: null })
    expect(wrapper.text()).toContain('Ten dzień ma już wyjątek')
    expect(wrapper.emitted('saved')).toBeUndefined()
  })

  it('moves the earliest date on at midnight while the form stays open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    // 23:59:30 on 7 January in Warsaw.
    vi.setSystemTime(new Date('2030-01-07T22:59:30Z'))
    const wrapper = await mount(OverrideForm, { employeeId: 'e1', openingHours })
    wrapper.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-07')
    expect(wrapper.findComponent(DateField).props('min')).toBe('2030-01-07')

    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.findComponent(DateField).props('min')).toBe('2030-01-08')
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('Wybierz dzisiejszą lub późniejszą datę')
    expect(api.addOverride).not.toHaveBeenCalled()
  })

  it('refuses a past date and an end before the start', async () => {
    const wrapper = await mount(OverrideForm, { employeeId: 'e1', openingHours })
    wrapper.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-06')
    await setTime(wrapper, 'Do', '09:00')
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('Wybierz dzisiejszą lub późniejszą datę')
    expect(wrapper.text()).toContain('Koniec musi być po początku')
    expect(api.addOverride).not.toHaveBeenCalled()
  })
})

describe('date and time fields', () => {
  const iPhone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 }

  it.each([
    ['an iPhone', iPhone, true],
    ['an iPad, which reports itself as a Mac', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }, true],
    ['a Mac', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }, false],
    ['an Android phone', { userAgent: 'Mozilla/5.0 (Linux; Android 15)', platform: 'Linux armv8l', maxTouchPoints: 5 }, false]
  ])('uses the native pickers only on %s', (_, device, expected) => {
    expect(prefersNativePickers(device)).toBe(expected)
  })

  it('renders native inputs on iOS', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(iPhone.userAgent)
    const time = await mount(TimeField, { modelValue: '09:30' })
    const date = await mount(DateField, { modelValue: '2030-01-07', min: '2030-01-01' })
    vi.restoreAllMocks()
    expect(time.get('input').attributes('type')).toBe('time')
    expect((time.get('input').element as HTMLInputElement).value).toBe('09:30')
    expect(date.get('input').attributes()).toMatchObject({ type: 'date', min: '2030-01-01' })
  })

  it('turns the Nuxt UI values into strings and back', async () => {
    const time = await mount(TimeField, { modelValue: '09:05' })
    const input = time.findComponent({ name: 'UInputTime' })
    expect(input.props('modelValue')).toMatchObject({ hour: 9, minute: 5 })
    input.vm.$emit('update:modelValue', { hour: 7, minute: 0 })
    input.vm.$emit('update:modelValue', undefined)
    expect(time.emitted('update:modelValue')).toEqual([['07:00'], ['']])

    const date = await mount(DateField, { modelValue: '', min: '2030-01-01' })
    const dateInput = date.findComponent({ name: 'UInputDate' })
    expect(dateInput.props('modelValue')).toBeUndefined()
    expect(dateInput.props('minValue')).toMatchObject({ year: 2030, month: 1, day: 1 })
    dateInput.vm.$emit('update:modelValue', { toString: () => '2030-02-03' })
    dateInput.vm.$emit('update:modelValue', undefined)
    expect(date.emitted('update:modelValue')).toEqual([['2030-02-03'], ['']])
  })

  it('opens a calendar from the date field and closes it after a pick', async () => {
    const date = await mount(DateField, { modelValue: '', min: '2030-01-01' })
    await date.find('[role="spinbutton"]').trigger('click')
    await settle()
    const calendar = date.findComponent({ name: 'UCalendar' })
    expect(calendar.props('minValue')).toMatchObject({ year: 2030, month: 1, day: 1 })
    calendar.vm.$emit('update:modelValue', { toString: () => '2030-01-15' })
    await flushPromises()
    expect(date.emitted('update:modelValue')).toEqual([['2030-01-15']])
    expect(date.findComponent({ name: 'UCalendar' }).exists()).toBe(false)
  })
})

describe('schedules page', () => {
  it('shows the first employee and switches to another one', async () => {
    const wrapper = await mount(SchedulesPage)
    await settle()
    expect(wrapper.text()).toContain('Godziny tygodniowe')
    expect(wrapper.text()).toContain('wt., 8 stycznia')
    expect(wrapper.text()).toContain('Dzień wolny')
    expect(api.schedule).toHaveBeenCalledWith('e1')
    expect(wrapper.text()).not.toContain('jest nieaktywny')

    await useRouter().replace({ query: { employee: 'e2' } })
    await settle()
    expect(api.schedule).toHaveBeenCalledWith('e2')
    expect(wrapper.text()).toContain('Ivy Bennett jest nieaktywny')
    await useRouter().replace({ query: {} })
  })

  it('saves the week and shows what the server stored', async () => {
    api.saveWeek.mockReturnValue(schedule('e1', { work_hours: [] }))
    const wrapper = await mount(SchedulesPage)
    await settle()
    await wrapper.findComponent(WeekHoursEditor).get('form').trigger('submit')
    await settle()
    expect(api.saveWeek).toHaveBeenCalledWith(expect.arrayContaining([{ start_time: '12:00', end_time: '18:00' }]))
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Zapisano godziny: Oliver Bennett', color: 'success' }))
    expect(wrapper.findAll('[role="switch"][aria-checked="true"]')).toHaveLength(0)
  })

  it('reports a failed save', async () => {
    api.saveWeek.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mount(SchedulesPage)
    await settle()
    await wrapper.findComponent(WeekHoursEditor).get('form').trigger('submit')
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error' }))
  })

  it('adds an override from the modal', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T10:00:00Z'))
    api.addOverride.mockReturnValue(schedule('e1', { schedule_overrides: [{ date: '2030-01-10', start_time: '10:00', end_time: '18:00' }] }))
    const wrapper = await mount(SchedulesPage)
    await settle()
    button('Dodaj wyjątek').click()
    await settle()
    const form = wrapper.findComponent(OverrideForm)
    expect(document.body.textContent).toContain('Nowy wyjątek: Oliver Bennett')
    form.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-10')
    await form.get('form').trigger('submit')
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dodano wyjątek' }))
    expect(wrapper.text()).toContain('czw., 10 stycznia')
  })

  it('keeps an override saved while a slower week save is still running', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T10:00:00Z'))
    let finishWeek: (value: EmployeeSchedule) => void = () => {}
    api.saveWeek.mockImplementation(() => new Promise((resolve) => {
      finishWeek = resolve
    }))
    const added = { date: '2030-01-10', start_time: null, end_time: null }
    api.addOverride.mockReturnValue(schedule('e1', { schedule_overrides: [added] }))
    const wrapper = await mount(SchedulesPage)
    await settle()
    await wrapper.findComponent(WeekHoursEditor).get('form').trigger('submit')
    await settle()

    button('Dodaj wyjątek').click()
    await settle()
    const form = wrapper.findComponent(OverrideForm)
    form.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-10')
    await form.get('form').trigger('submit')
    await settle()
    // The week response was read before the override was added, so its overrides are out of date.
    finishWeek(schedule('e1', { work_hours: [], schedule_overrides: [] }))
    await settle()
    expect(wrapper.text()).toContain('czw., 10 stycznia')
    expect(wrapper.findAll('[role="switch"][aria-checked="true"]')).toHaveLength(0)
  })

  it('keeps unsaved weekly hours when an override is saved', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T10:00:00Z'))
    api.addOverride.mockReturnValue(schedule('e1', { schedule_overrides: [] }))
    const wrapper = await mount(SchedulesPage)
    await settle()
    await wrapper.get('[aria-label="Wtorek: pracuje"]').trigger('click')
    expect(wrapper.get('[aria-label="Wtorek: pracuje"]').attributes('aria-checked')).toBe('true')

    button('Dodaj wyjątek').click()
    await settle()
    const form = wrapper.findComponent(OverrideForm)
    form.findComponent(DateField).vm.$emit('update:modelValue', '2030-01-10')
    await form.get('form').trigger('submit')
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dodano wyjątek' }))
    expect(wrapper.get('[aria-label="Wtorek: pracuje"]').attributes('aria-checked')).toBe('true')
  })

  it('ignores a save that finishes after another employee was picked', async () => {
    let finish: (value: EmployeeSchedule) => void = () => {}
    api.saveWeek.mockImplementation(() => new Promise((resolve) => {
      finish = resolve
    }))
    const wrapper = await mount(SchedulesPage)
    await settle()
    await wrapper.findComponent(WeekHoursEditor).get('form').trigger('submit')
    await settle()
    await useRouter().replace({ query: { employee: 'e2' } })
    await settle()
    // An unsaved edit on the second employee must survive the late response for the first.
    await wrapper.get('[aria-label="Wtorek: pracuje"]').trigger('click')
    finish(schedule('e1', { work_hours: [] }))
    await settle()
    expect(wrapper.text()).toContain('Ivy Bennett jest nieaktywny')
    expect(wrapper.findAll('[role="switch"][aria-checked="true"]')).toHaveLength(4)
    await useRouter().replace({ query: {} })
  })

  it('closes an open dialog when another employee is picked, so it cannot act on them', async () => {
    await mount(SchedulesPage)
    await settle()
    button('Usuń wyjątek: wt., 8 stycznia').click()
    await settle()
    expect(document.body.textContent).toContain('Usunąć wyjątek: wt., 8 stycznia?')

    await useRouter().replace({ query: { employee: 'e2' } })
    await settle()
    expect(document.body.textContent).not.toContain('Usunąć wyjątek')
    expect(api.deleteOverride).not.toHaveBeenCalled()
    await useRouter().replace({ query: {} })
  })

  it('hides the forms until the picked employee is loaded, so they cannot save the previous schedule', async () => {
    let finish: (value: EmployeeSchedule) => void = () => {}
    const wrapper = await mount(SchedulesPage)
    await settle()
    api.schedule.mockImplementation(() => new Promise((resolve) => {
      finish = resolve
    }))
    await useRouter().replace({ query: { employee: 'e2' } })
    await settle()
    expect(wrapper.findComponent(WeekHoursEditor).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Dodaj wyjątek')
    expect(wrapper.get('[role="status"]').text()).toBe('Wczytywanie grafiku...')

    finish(schedule('e2'))
    await settle()
    expect(wrapper.findComponent(WeekHoursEditor).exists()).toBe(true)
    await useRouter().replace({ query: {} })
  })

  it('opens an override for editing', async () => {
    await mount(SchedulesPage)
    await settle()
    button('Edytuj wyjątek: śr., 9 stycznia').click()
    await settle()
    expect(document.body.textContent).toContain('Edycja wyjątku: śr., 9 stycznia')
    expect(button('Zapisz')).toBeTruthy()
  })

  it('deletes an override after confirming', async () => {
    api.deleteOverride.mockReturnValueOnce(schedule('e1', { schedule_overrides: [] })).mockImplementationOnce(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mount(SchedulesPage)
    await settle()
    button('Usuń wyjątek: wt., 8 stycznia').click()
    await settle()
    expect(document.body.textContent).toContain('Usunąć wyjątek: wt., 8 stycznia?')
    button('Usuń').click()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Usunięto wyjątek' }))
    expect(wrapper.text()).toContain('Brak wyjątków od tygodniowych godzin.')
  })

  it('reports a failed delete', async () => {
    api.deleteOverride.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    await mount(SchedulesPage)
    await settle()
    button('Usuń wyjątek: wt., 8 stycznia').click()
    await settle()
    button('Usuń').click()
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nie udało się usunąć wyjątku. Spróbuj ponownie.', color: 'error' }))
  })

  it('has an empty state without employees', async () => {
    api.employees.mockReturnValue([])
    const wrapper = await mount(SchedulesPage)
    await settle()
    expect(wrapper.text()).toContain('Nie ma jeszcze pracowników')
    expect(api.schedule).not.toHaveBeenCalled()
  })
})

describe('my schedule page', () => {
  it('shows the week with warnings and the overrides, without editing', async () => {
    api.mySchedule.mockReturnValue(schedule())
    const wrapper = await mount(MySchedulePage)
    await settle()
    const week = rows(wrapper)
    expect(week[0]).toContain('12:00 – 18:00')
    expect(week[1]).toContain('Wolne')
    expect(week[6]).toContain('Salon zamknięty')
    expect(wrapper.text()).toContain('śr., 9 stycznia')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('shows an override on the next date of its weekday in place of the weekly hours', async () => {
    // Monday 7 January 2030: the overrides fall on the coming Tuesday and Wednesday.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-07T10:00:00Z'))
    api.mySchedule.mockReturnValue(schedule('e1', {
      work_hours: [{ weekday: 1, start_time: '12:00', end_time: '18:00' }, { weekday: 2, start_time: '12:00', end_time: '18:00' }],
      schedule_overrides: [{ date: '2030-01-08', start_time: null, end_time: null }, { date: '2030-01-09', start_time: '10:00', end_time: '14:00' }]
    }))
    const wrapper = await mount(MySchedulePage)
    await settle()
    const [monday, tuesday, wednesday] = rows(wrapper)
    expect(monday).not.toContain('Wyjątek')
    expect(tuesday).toContain('Wolne')
    expect(tuesday).toContain('Wyjątek: wt., 8 stycznia')
    expect(wednesday).toContain('10:00 – 14:00')
    expect(wednesday).toContain('Wyjątek: śr., 9 stycznia')
  })

  it('moves the week on at midnight while the page stays open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    // 23:59:30 on Monday 7 January in Warsaw; the override falls on that Monday.
    vi.setSystemTime(new Date('2030-01-07T22:59:30Z'))
    api.mySchedule.mockReturnValue(schedule('e1', { schedule_overrides: [{ date: '2030-01-07', start_time: null, end_time: null }] }))
    const wrapper = await mount(MySchedulePage)
    await settle()
    expect(rows(wrapper)[0]).toContain('Wyjątek: pon., 7 stycznia')

    await vi.advanceTimersByTimeAsync(60_000)
    // From Tuesday on, Monday means the next one, 14 January, which has no override.
    expect(rows(wrapper)[0]).toContain('12:00 – 18:00')
    expect(rows(wrapper)[0]).not.toContain('Wyjątek')
  })

  it('says when the schedule cannot be loaded', async () => {
    api.mySchedule.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mount(MySchedulePage)
    await settle()
    expect(wrapper.text()).toContain('Nie udało się wczytać grafiku.')
  })
})

describe('salon settings page', () => {
  it('saves the opening hours', async () => {
    api.saveOpeningHours.mockImplementation((week: unknown[]) => week.flatMap((day, weekday) => day ? [{ weekday, ...day }] : []))
    const wrapper = await mount(SettingsPage)
    await settle()
    expect(rows(wrapper)[6]).toContain('Zamknięte')
    await wrapper.get('[aria-label="Niedziela: otwarte"]').trigger('click')
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(api.saveOpeningHours).toHaveBeenCalledWith([...openingHours.map(({ start_time, end_time }) => ({ start_time, end_time })), { start_time: '10:00', end_time: '18:00' }])
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Zapisano godziny otwarcia' }))
  })

  it('reports a failed save', async () => {
    api.saveOpeningHours.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    const wrapper = await mount(SettingsPage)
    await settle()
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
  })

  async function submitBreak(minutes: number | null) {
    const wrapper = await mount(SettingsPage)
    await settle()
    const form = wrapper.getComponent(VisitBreakForm)
    const input = form.getComponent({ name: 'UInputNumber' })
    expect(input.props('modelValue')).toBe(10)
    input.vm.$emit('update:modelValue', minutes)
    await form.get('form').trigger('submit')
    await settle()
    return form
  }

  it('saves the break between visits', async () => {
    api.saveVisitBreak.mockImplementation((body: unknown) => body)
    await submitBreak(20)
    expect(api.saveVisitBreak).toHaveBeenCalledWith({ visit_break_minutes: 20 })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Zapisano przerwę między wizytami' }))
  })

  it('asks for a break when the field is empty, and reports a failed save', async () => {
    const form = await submitBreak(null)
    expect(form.text()).toContain('Podaj od 0 do 60 minut, co 5')
    expect(api.saveVisitBreak).not.toHaveBeenCalled()

    api.saveVisitBreak.mockImplementation(() => {
      throw createError({ statusCode: 500 })
    })
    await submitBreak(20)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
  })
})
