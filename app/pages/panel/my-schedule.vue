<script setup lang="ts">
definePageMeta({ layout: 'panel', middleware: 'employee' })
useHead({ title: 'Mój grafik · Skeddy' })

const [{ data: schedule, error }, { data: openingHours, error: openingHoursError }] = await Promise.all([
  useFetch('/api/panel/my-schedule'),
  useFetch('/api/opening-hours', { default: () => [] })
])

const week = computed(() => weekdayNames.map((day, weekday) => ({
  day,
  weekday,
  hours: schedule.value?.work_hours.find(entry => entry.weekday === weekday)
})))
</script>

<template>
  <div class="space-y-6">
    <h1 class="text-2xl font-semibold">
      Mój grafik
    </h1>

    <UAlert v-if="error || openingHoursError || !schedule" color="error" variant="soft" icon="i-lucide-circle-alert" title="Nie udało się wczytać grafiku. Odśwież stronę." />

    <div v-else class="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <UPageCard title="Godziny tygodniowe" variant="subtle">
        <ul class="divide-y divide-default">
          <li v-for="entry in week" :key="entry.day" class="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <span class="w-28 font-medium text-highlighted">{{ entry.day }}</span>
            <span v-if="entry.hours" class="w-28">{{ entry.hours.start_time }}–{{ entry.hours.end_time }}</span>
            <span v-else class="w-28 text-muted">Wolne</span>
            <OpeningHoursWarning v-if="entry.hours" :hours="entry.hours" :weekday="entry.weekday" :opening-hours="openingHours" />
          </li>
        </ul>
      </UPageCard>

      <UPageCard title="Wyjątki" variant="subtle">
        <OverrideList :overrides="schedule.schedule_overrides" />
      </UPageCard>
    </div>
  </div>
</template>
