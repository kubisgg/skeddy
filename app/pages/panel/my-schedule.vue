<script setup lang="ts">
definePageMeta({ layout: 'panel', middleware: 'employee' })
useHead({ title: 'Mój grafik · Skeddy' })

const [{ data: schedule, error }, { data: openingHours, error: openingHoursError }] = await Promise.all([
  useFetch('/api/panel/my-schedule'),
  useFetch('/api/opening-hours', { default: () => [] })
])

const week = computed(() => weekdayNames.map((day, weekday) => {
  const hours = schedule.value?.work_hours.find(entry => entry.weekday === weekday)
  return { day, hours, warning: hours && openingHoursWarning(hours, weekday, openingHours.value) }
}))
</script>

<template>
  <div class="max-w-3xl space-y-6">
    <h1 class="text-2xl font-semibold">
      Mój grafik
    </h1>

    <UAlert v-if="error || openingHoursError || !schedule" color="error" variant="soft" icon="i-lucide-circle-alert" title="Nie udało się wczytać grafiku. Odśwież stronę." />

    <template v-else>
      <UPageCard title="Godziny tygodniowe" description="Grafik ustala właściciel salonu albo osoba, która ma do tego uprawnienia." variant="subtle">
        <ul class="divide-y divide-default">
          <li v-for="entry in week" :key="entry.day" class="grid gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[8rem_1fr]">
            <span class="font-medium text-highlighted">{{ entry.day }}</span>
            <div>
              <span v-if="entry.hours">{{ entry.hours.start_time }}–{{ entry.hours.end_time }}</span>
              <span v-else class="text-muted">Wolne</span>
              <p v-if="entry.warning" class="mt-1 flex items-start gap-1.5 text-sm text-warning">
                <UIcon name="i-lucide-triangle-alert" class="mt-0.5 size-4 shrink-0" />
                {{ entry.warning }}
              </p>
            </div>
          </li>
        </ul>
      </UPageCard>

      <UPageCard title="Wyjątki" description="Dni, w których pracujesz inaczej niż zwykle." variant="subtle">
        <OverrideList :overrides="schedule.schedule_overrides" />
      </UPageCard>
    </template>
  </div>
</template>
