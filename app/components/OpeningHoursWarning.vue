<script setup lang="ts">
import type { TimeRange, WeekdayHours } from '~~/shared/utils/schedule-rules'

const props = defineProps<{ hours: TimeRange, weekday: number, openingHours: WeekdayHours[] }>()

// Short and on one line, so it sits next to the time fields and never pushes the rows below while typing.
const label = computed(() => {
  const conflict = openingHoursConflict(props.hours, props.weekday, props.openingHours)
  if (conflict === 'closed') {
    return 'Salon zamknięty'
  }
  const open = props.openingHours.find(entry => entry.weekday === props.weekday)
  return conflict === 'outside' && open ? `Salon otwarty ${formatHours(open)}` : undefined
})
</script>

<template>
  <UBadge v-if="label" :label="label" color="warning" variant="subtle" icon="i-lucide-triangle-alert" class="whitespace-nowrap" />
</template>
