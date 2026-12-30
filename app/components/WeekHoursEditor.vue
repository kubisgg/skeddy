<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { TimeRange, WeekdayHours } from '~~/shared/utils/schedule-rules'

const props = defineProps<{
  hours: WeekdayHours[]
  /** Names the day switch for screen readers, e.g. "Pracuje" or "Otwarte". */
  openLabel: string
  /** Shown instead of the times on a day without hours, e.g. "Wolne" or "Zamknięte". */
  closedLabel: string
  /** Given for an employee's week: hours the salon is not open for get a warning, and closed days start from them. */
  openingHours?: WeekdayHours[]
  saving?: boolean
}>()

const emit = defineEmits<{ save: [week: (TimeRange | null)[]] }>()

const state = reactive({ days: toDrafts(props.hours, props.openingHours) })
// Errors show only after a save attempt, so half-typed times do not flash errors and shift the rows.
const attempted = ref(false)

function validate(): FormError[] {
  return (parseWeekInput(fromDrafts(state.days)).issues ?? []).map(({ weekday, code }) => ({
    name: `days.${weekday}`,
    message: code === 'order' ? 'Koniec musi być po początku' : 'Podaj obie godziny'
  }))
}

function showWarning(day: DayDraft) {
  return props.openingHours && day.open && !timeRangeProblem(day.start_time, day.end_time)
}
</script>

<template>
  <!-- Without `novalidate` the browser stops a half-typed time in a native field with its own message instead of ours. -->
  <UForm
    :state="state"
    :validate="validate"
    :validate-on="attempted ? ['input', 'change', 'blur'] : []"
    :disabled="saving"
    novalidate
    @submit="emit('save', fromDrafts(state.days))"
    @error="attempted = true"
  >
    <ul class="divide-y divide-default">
      <li v-for="(day, weekday) in state.days" :key="weekday" class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0">
        <span class="w-28 font-medium text-highlighted">{{ weekdayNames[weekday] }}</span>
        <USwitch v-model="day.open" :aria-label="`${weekdayNames[weekday]}: ${openLabel.toLowerCase()}`" />
        <UFormField v-if="day.open" :name="`days.${weekday}`">
          <div class="flex items-center gap-2">
            <TimeField v-model="day.start_time" :aria-label="`${weekdayNames[weekday]}, od`" />
            <span class="text-muted" aria-hidden="true">–</span>
            <TimeField v-model="day.end_time" :aria-label="`${weekdayNames[weekday]}, do`" />
          </div>
        </UFormField>
        <!-- As tall as the time fields, so switching a day on or off does not move the rows below. -->
        <span v-else class="leading-8 text-muted">{{ closedLabel }}</span>
        <OpeningHoursWarning v-if="showWarning(day)" :hours="day" :weekday="weekday" :opening-hours="openingHours!" />
      </li>
    </ul>

    <div class="mt-4 flex justify-end border-t border-default pt-4">
      <UButton type="submit" label="Zapisz" :loading="saving" />
    </div>
  </UForm>
</template>
