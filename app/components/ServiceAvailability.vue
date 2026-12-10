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
    const first = [...slotsByDate.value].find(([, times]) => times.length)
    date.value = first ? parseDate(first[0]) : undefined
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

watch(slots, (times) => {
  if (slot.value && !times.includes(slot.value)) slot.value = undefined
})

watch(employeeId, load, { immediate: true })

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
</script>

<template>
  <UModal v-model:open="open" :title="`Umów: ${service.name}`" :description="`${formatDuration(service.duration_minutes)} · ${formatPrice(service.price)}`">
    <template #body>
      <p v-if="employeesError" class="text-muted" role="alert">
        Nie udało się wczytać pracowników. Odśwież stronę.
      </p>

      <p v-else-if="!performers.length" class="text-muted">
        Tej usługi nie wykonuje teraz żaden pracownik.
      </p>

      <div v-else class="flex flex-col gap-4">
        <UFormField label="Pracownik" name="employee">
          <USelect v-model="employeeId" :items="employeeItems" placeholder="Wybierz pracownika" class="w-full" />
        </UFormField>

        <p v-if="!employeeId" class="text-sm text-muted">
          Wybierz pracownika, aby zobaczyć wolne terminy.
        </p>

        <p v-else-if="loading && !hasFreeDays" class="text-sm text-muted" role="status">
          Sprawdzamy wolne terminy…
        </p>

        <UAlert
          v-else-if="failed === 'gone'"
          color="warning"
          variant="soft"
          icon="i-lucide-refresh-cw"
          title="Oferta salonu właśnie się zmieniła. Odśwież stronę, aby zobaczyć aktualne usługi i pracowników."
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
        />

        <div v-else-if="availability" :aria-busy="loading">
          <!-- Outside the inert part, which screen readers skip. -->
          <p v-if="loading" class="sr-only" role="status">
            Sprawdzamy wolne terminy…
          </p>
          <div class="flex flex-col gap-4 transition-opacity" :class="{ 'opacity-50': loading }" :inert="loading">
            <UCalendar
              :key="availability.employee.id"
              :model-value="date"
              :min-value="minValue"
              :max-value="maxValue"
              :is-date-unavailable="isDateUnavailable"
              prevent-deselect
              locale="pl-PL"
              :week-starts-on="1"
              class="self-center"
              @update:model-value="pickDate"
            />

            <div v-if="date">
              <h3 class="mb-2 text-sm font-medium text-highlighted">
                Wolne godziny: {{ formatDate(date.toString()) }}
              </h3>
              <div class="grid grid-cols-4 gap-2 sm:grid-cols-5" role="group" aria-label="Wolne godziny">
                <UButton
                  v-for="time in slots"
                  :key="time"
                  :label="time"
                  :variant="slot === time ? 'solid' : 'outline'"
                  :color="slot === time ? 'primary' : 'neutral'"
                  :aria-pressed="slot === time"
                  class="justify-center"
                  @click="slot = time"
                />
              </div>
              <p v-if="!slots.length" class="text-sm text-muted">
                Tego dnia nie ma już wolnych godzin.
              </p>
            </div>

            <p v-if="date && slot" class="rounded-md bg-elevated p-3 text-sm" aria-live="polite">
              Wybrany termin: <strong>{{ formatDate(date.toString()) }}, {{ slot }}</strong> u {{ employeeName }}.
            </p>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
