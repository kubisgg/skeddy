<script setup lang="ts">
import { parseDate, type DateValue } from '@internationalized/date'
import type { Availability } from '~~/server/utils/availability'
import type { PublicEmployee } from '~~/server/utils/employees'
import type { PublicService } from '~~/server/utils/services'

const props = defineProps<{ service: PublicService, employees: PublicEmployee[], employeesError?: boolean }>()
const open = defineModel<boolean>('open', { required: true })

const performers = computed(() => props.employees.filter(employee => employee.categories.includes(props.service.category)))
const employeeItems = computed(() => performers.value.map(employee => ({ label: `${employee.name} ${employee.last_name}`, value: employee.id })))
const employeeId = ref(performers.value.length === 1 ? performers.value[0]!.id : undefined)

const availability = ref<Availability>()
const loading = ref(false)
/** 'gone' when the service or employee left the offer after the page loaded, so retrying cannot help. */
const failed = ref<'gone' | 'error'>()
const date = ref<DateValue>()
const slot = ref<string>()

const step = ref<'times' | 'contact'>('times')
const contact = ref<BookingContact>({ client_name: '', client_last_name: '', client_phone: '', client_email: '' })
const saving = ref(false)
const confirmation = ref<BookingConfirmation>()
/** Why the client was sent back from the contact form to the times. */
const notice = ref<'taken' | 'expired'>()
/** The day to stay on after a conflict, also when the reload has to be retried. */
let preferredDate: string | undefined

// Only the latest request may fill the calendar, so switching employees quickly cannot show the wrong person's times.
let request = 0

async function load() {
  const id = employeeId.value
  const current = ++request
  slot.value = undefined
  failed.value = undefined
  if (!id) {
    availability.value = undefined
    date.value = undefined
    loading.value = false
    return
  }
  // The previous employee's calendar stays, dimmed, until the new times arrive, so the dialog keeps its height.
  loading.value = true
  now.value = new Date()
  try {
    const result = await $fetch('/api/availability', { query: { service_id: props.service.id, employee_id: id } })
    if (current !== request) return
    availability.value = result
    const freeDates = [...slotsByDate.value].filter(([, times]) => times.length).map(([day]) => day)
    const day = freeDates.find(free => free === preferredDate) ?? freeDates[0]
    date.value = day ? parseDate(day) : undefined
  } catch (error) {
    if (current !== request) return
    availability.value = undefined
    date.value = undefined
    failed.value = (error as { statusCode?: number }).statusCode === 404 ? 'gone' : 'error'
  } finally {
    if (current === request) loading.value = false
  }
}

// The times come in once, so the dialog drops those that pass or come too close while it stays open.
// ServiceList keeps the last dialog mounted after it closes, so the clock only ticks while it is open.
const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | undefined
watch(open, (isOpen) => {
  clearInterval(timer)
  timer = undefined
  if (!isOpen) return
  now.value = new Date()
  timer = setInterval(() => {
    now.value = new Date()
  }, 60_000)
}, { immediate: true })
onScopeDispose(() => clearInterval(timer))

const slotsByDate = computed(() => {
  const cutoff = bookingCutoff(now.value)
  return new Map((availability.value?.days ?? []).map(day => [
    day.date,
    day.slots.filter(time => toMinutes(time) >= earliestStart(day.date, cutoff))
  ]))
})
const hasFreeDays = computed(() => [...slotsByDate.value.values()].some(times => times.length))
const minValue = computed(() => availability.value ? parseDate(availability.value.days[0]!.date) : undefined)
const maxValue = computed(() => availability.value ? parseDate(availability.value.days.at(-1)!.date) : undefined)
const slots = computed(() => date.value ? slotsByDate.value.get(date.value.toString()) ?? [] : [])
const employeeName = computed(() => employeeItems.value.find(item => item.value === employeeId.value)?.label ?? '')

const periodNames = { morning: 'Rano', afternoon: 'Po południu', evening: 'Wieczorem' }
type Period = keyof typeof periodNames

function periodOf(time: string): Period {
  return time < '12:00' ? 'morning' : time < '17:00' ? 'afternoon' : 'evening'
}

const slotsByPeriod = computed(() => Map.groupBy(slots.value, periodOf))
const periodItems = computed(() => (Object.keys(periodNames) as Period[]).map(value => ({ value, label: periodNames[value], disabled: !slotsByPeriod.value.has(value) })))
const pickedPeriod = ref<Period>()
// Falls back when the picked part of the day has no free times, for example after changing the day.
const period = computed({
  get: () => pickedPeriod.value && slotsByPeriod.value.has(pickedPeriod.value) ? pickedPeriod.value : slotsByPeriod.value.keys().next().value,
  set: (value) => {
    pickedPeriod.value = value
  }
})
const periodSlots = computed(() => period.value ? slotsByPeriod.value.get(period.value)! : [])

// A request in flight may still succeed, so its time is only checked again after it fails.
watch([slots, saving], () => {
  if (!slot.value || saving.value || slots.value.includes(slot.value)) return
  slot.value = undefined
  if (step.value === 'contact') {
    notice.value = 'expired'
    step.value = 'times'
  }
})

watch(employeeId, () => {
  preferredDate = undefined
  notice.value = undefined
  load()
}, { immediate: true })

function isDateUnavailable(value: DateValue) {
  return !slotsByDate.value.get(value.toString())?.length
}

function pickDate(value: unknown) {
  const picked = value as DateValue | undefined
  // The calendar reports a click on the selected day too, which must keep the chosen time.
  if (picked?.toString() === date.value?.toString()) return
  date.value = picked
  slot.value = undefined
}

// Also blocks Escape and clicks outside: the open dialog does not pick up a change of `dismissible`.
const dialogOpen = computed({
  get: () => open.value,
  set: (value) => {
    if (value || !saving.value) open.value = value
  }
})

function enterContact() {
  notice.value = undefined
  step.value = 'contact'
}

function timeTaken() {
  // The server also refuses a time that came too close since the last tick.
  now.value = new Date()
  notice.value = slots.value.includes(slot.value!) ? 'taken' : 'expired'
  preferredDate = date.value?.toString()
  step.value = 'times'
  load()
}

function offerGone() {
  availability.value = undefined
  date.value = undefined
  slot.value = undefined
  failed.value = 'gone'
  step.value = 'times'
}

const timesStep = useTemplateRef('timesStep')
const confirmed = useTemplateRef('confirmed')
const summaryId = useId()

// The contact form focuses its first field itself.
watch(step, (current) => {
  if (current === 'times') timesStep.value?.querySelector<HTMLElement>('[role="alert"], [aria-pressed="true"]')?.focus()
}, { flush: 'post' })
watch(confirmation, () => confirmed.value?.focus(), { flush: 'post' })
</script>

<template>
  <!-- The height is fixed, so the dialog does not jump between days, employees and steps. -->
  <UModal
    v-model:open="dialogOpen"
    :close="{ disabled: saving }"
    :title="confirmation ? 'Wizyta umówiona' : `Umów: ${service.name}`"
    :description="`${formatDuration((confirmation?.service ?? service).duration_minutes)} · ${formatPrice((confirmation ?? service).price)}`"
    :ui="{ content: 'h-[46rem] sm:h-[39rem] sm:max-w-3xl', body: 'flex flex-col' }"
  >
    <template #body>
      <div v-if="confirmation" class="m-auto flex w-full max-w-sm flex-col items-center gap-6">
        <UIcon name="i-lucide-circle-check" class="size-12 text-primary" />
        <div ref="confirmed" tabindex="-1" role="group" aria-label="Wizyta umówiona" :aria-describedby="summaryId" class="w-full outline-none">
          <BookingSummary
            :id="summaryId"
            :service="confirmation.service.name"
            :employee="`${confirmation.employee.name} ${confirmation.employee.last_name}`"
            :date="confirmation.date"
            :time="formatHours(confirmation)"
            :price="confirmation.price"
          />
        </div>
        <UButton label="Zamknij" @click="dialogOpen = false" />
      </div>

      <BookingContactForm
        v-else-if="step === 'contact' && employeeId && date && slot"
        v-model:contact="contact"
        v-model:saving="saving"
        :service="service"
        :employee="{ id: employeeId, name: employeeName }"
        :date="date.toString()"
        :start-time="slot"
        @booked="confirmation = $event"
        @back="step = 'times'"
        @taken="timeTaken"
        @gone="offerGone"
      />

      <p v-else-if="employeesError" class="m-auto text-muted" role="alert">
        Nie udało się wczytać pracowników. Odśwież stronę.
      </p>

      <p v-else-if="!performers.length" class="m-auto text-muted">
        Tej usługi nie wykonuje teraz żaden pracownik.
      </p>

      <div v-else ref="timesStep" class="flex flex-1 flex-col gap-5">
        <UAlert
          v-if="notice"
          color="warning"
          variant="soft"
          icon="i-lucide-clock-alert"
          :title="notice === 'taken' ? 'Ktoś właśnie zajął ten termin. Wybierz inny.' : 'Na ten termin jest już za późno. Wybierz inny.'"
          role="alert"
          tabindex="-1"
          class="shrink-0 outline-none"
        />

        <UFormField label="Pracownik" name="employee">
          <USelect v-model="employeeId" :items="employeeItems" placeholder="Wybierz pracownika" class="w-full" />
        </UFormField>

        <p v-if="!employeeId" class="m-auto text-sm text-muted">
          Wybierz pracownika, aby zobaczyć wolne terminy.
        </p>

        <p v-else-if="loading && !hasFreeDays" class="m-auto text-sm text-muted" role="status">
          Sprawdzamy wolne terminy…
        </p>

        <UAlert
          v-else-if="failed === 'gone'"
          color="warning"
          variant="soft"
          icon="i-lucide-refresh-cw"
          title="Oferta salonu właśnie się zmieniła. Odśwież stronę, aby zobaczyć aktualne usługi i pracowników."
          role="alert"
          tabindex="-1"
          class="outline-none"
        />

        <UAlert
          v-else-if="failed"
          color="error"
          variant="soft"
          icon="i-lucide-circle-alert"
          title="Nie udało się wczytać wolnych terminów."
          :actions="[{ label: 'Spróbuj ponownie', color: 'neutral', variant: 'outline', onClick: load }]"
        />

        <UEmpty
          v-else-if="availability && !hasFreeDays"
          icon="i-lucide-calendar-x"
          title="Brak wolnych terminów"
          :description="`${employeeName} nie ma wolnych terminów na tę usługę w najbliższych 4 tygodniach. Wybierz innego pracownika albo zajrzyj później.`"
          variant="soft"
          class="flex-1"
        />

        <div v-else-if="availability" :aria-busy="loading">
          <!-- Outside the inert part, which screen readers skip. -->
          <p v-if="loading" class="sr-only" role="status">
            Sprawdzamy wolne terminy…
          </p>
          <div class="grid gap-6 transition-opacity sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-8" :class="{ 'opacity-50': loading }" :inert="loading">
            <UCalendar
              :key="availability.employee.id"
              :model-value="date"
              :min-value="minValue"
              :max-value="maxValue"
              :is-date-unavailable="isDateUnavailable"
              :year-controls="false"
              :view-control="false"
              prevent-deselect
              locale="pl-PL"
              :week-starts-on="1"
              weekday-format="short"
              size="lg"
              class="justify-self-center"
              :ui="{
                headCell: 'text-xs font-medium text-muted',
                cellTrigger: 'data-unavailable:no-underline data-unavailable:text-dimmed not-data-unavailable:font-semibold not-data-unavailable:not-data-selected:bg-primary/10'
              }"
              @update:model-value="pickDate"
            />

            <div v-if="date" class="flex flex-col gap-4">
              <h3 class="font-medium text-highlighted">
                Wolne godziny: {{ formatDate(date.toString()) }}
              </h3>
              <template v-if="slots.length">
                <UTabs v-model="period" :items="periodItems" :content="false" size="sm" />
                <div class="grid grid-cols-4 gap-2" role="group" aria-label="Wolne godziny">
                  <UButton
                    v-for="time in periodSlots"
                    :key="time"
                    :label="time"
                    :variant="slot === time ? 'solid' : 'outline'"
                    :color="slot === time ? 'primary' : 'neutral'"
                    :aria-pressed="slot === time"
                    class="justify-center"
                    @click="slot = time"
                  />
                </div>
              </template>
              <p v-else class="text-sm text-muted">
                Tego dnia nie ma już wolnych godzin.
              </p>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Always there on this step, so choosing a time does not move anything. -->
    <template v-if="step === 'times' && performers.length && !employeesError" #footer>
      <p class="text-sm" aria-live="polite">
        <template v-if="date && slot">
          Wybrany termin: <strong>{{ formatDate(date.toString()) }}, {{ slot }}</strong>
        </template>
        <span v-else class="text-muted">Wybierz dzień i godzinę</span>
      </p>
      <UButton label="Dalej" class="ml-auto" :disabled="!slot" @click="enterContact" />
    </template>
  </UModal>
</template>
