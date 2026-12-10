<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { TimeRange, WeekdayHours } from '~~/shared/utils/schedule-rules'

const props = defineProps<{
  hours: WeekdayHours[]
  /** Switch label for a day with hours, e.g. "Pracuje" or "Otwarte". */
  openLabel: string
  /** Shown instead of the times on a day without hours, e.g. "Wolne" or "Zamknięte". */
  closedLabel: string
  /** Given for an employee's week: hours the salon is not open for get a warning, and closed days start from them. */
  openingHours?: WeekdayHours[]
  saving?: boolean
}>()

const emit = defineEmits<{ save: [week: (TimeRange | null)[]] }>()

const state = reactive({ days: toDrafts(props.hours, props.openingHours) })

function validate(): FormError[] {
  return (parseWeekInput(fromDrafts(state.days)).issues ?? []).map(({ weekday, code }) => ({
    name: `days.${weekday}`,
    message: code === 'order' ? 'Koniec musi być po początku' : 'Podaj obie godziny'
  }))
}

function warning(day: DayDraft, weekday: number) {
  if (!props.openingHours || !day.open || timeRangeProblem(day.start_time, day.end_time)) {
    return undefined
  }
  return openingHoursWarning(day, weekday, props.openingHours)
}
</script>

<template>
  <UForm :state="state" :validate="validate" @submit="emit('save', fromDrafts(state.days))">
    <ul class="divide-y divide-default">
      <li v-for="(day, weekday) in state.days" :key="weekday" class="grid items-start gap-x-4 gap-y-2 py-3 first:pt-0 sm:grid-cols-[8rem_8rem_1fr]">
        <span class="font-medium text-highlighted sm:pt-1.5">{{ weekdayNames[weekday] }}</span>
        <USwitch v-model="day.open" :label="openLabel" :aria-label="`${weekdayNames[weekday]}: ${openLabel.toLowerCase()}`" class="sm:pt-1.5" />
        <div v-if="day.open" class="min-w-0">
          <UFormField :name="`days.${weekday}`">
            <div class="flex items-center gap-2">
              <TimeField v-model="day.start_time" :aria-label="`${weekdayNames[weekday]}, od`" />
              <span class="text-muted" aria-hidden="true">–</span>
              <TimeField v-model="day.end_time" :aria-label="`${weekdayNames[weekday]}, do`" />
            </div>
          </UFormField>
          <p v-if="warning(day, weekday)" class="mt-1.5 flex items-start gap-1.5 text-sm text-warning">
            <UIcon name="i-lucide-triangle-alert" class="mt-0.5 size-4 shrink-0" />
            {{ warning(day, weekday) }}
          </p>
        </div>
        <span v-else class="text-muted sm:pt-1.5">{{ closedLabel }}</span>
      </li>
    </ul>

    <div class="mt-4 flex justify-end border-t border-default pt-4">
      <UButton type="submit" label="Zapisz" :loading="saving" />
    </div>
  </UForm>
</template>
