<script setup lang="ts">
definePageMeta({ layout: 'panel', middleware: 'employee' })
useHead({ title: 'Mój grafik · Skeddy' })

const [{ data: schedule, error }, { data: openingHours, error: openingHoursError }] = await Promise.all([
  useFetch('/api/panel/my-schedule'),
  useFetch('/api/opening-hours', { default: () => [] })
])

function addDays(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

// Each weekday shows its next date from today on, so an override on that date replaces the weekly hours.
const week = computed(() => {
  const today = salonToday()
  return weekdayNames.map((day, weekday) => {
    const date = addDays(today, (weekday - weekdayOf(today) + 7) % 7)
    const override = schedule.value?.schedule_overrides.find(entry => entry.date === date)
    const weekly = schedule.value?.work_hours.find(entry => entry.weekday === weekday)
    const times = override ?? weekly
    const hours = times?.start_time && times.end_time ? { start_time: times.start_time, end_time: times.end_time } : undefined
    return { day, weekday, hours, overrideDate: override && formatDate(date) }
  })
})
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
            <UBadge v-if="entry.overrideDate" :label="`Wyjątek: ${entry.overrideDate}`" color="info" variant="subtle" icon="i-lucide-calendar-clock" />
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
