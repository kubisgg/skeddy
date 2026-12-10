<script setup lang="ts">
import type { DateHours } from '~~/shared/utils/schedule-rules'

defineProps<{ overrides: DateHours[] }>()
defineSlots<{ actions?: (props: { override: DateHours }) => unknown }>()
</script>

<template>
  <ul v-if="overrides.length" class="divide-y divide-default">
    <li v-for="override in overrides" :key="override.date" class="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
      <span class="w-40 font-medium text-highlighted">{{ formatDate(override.date) }}</span>
      <UBadge v-if="!override.start_time" label="Dzień wolny" color="neutral" variant="subtle" />
      <span v-else>{{ formatHours({ start_time: override.start_time, end_time: override.end_time! }) }}</span>
      <div class="ml-auto flex gap-1">
        <slot name="actions" :override="override" />
      </div>
    </li>
  </ul>
  <p v-else class="text-muted">
    Brak wyjątków od tygodniowych godzin.
  </p>
</template>
