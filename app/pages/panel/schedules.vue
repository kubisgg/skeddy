<script setup lang="ts">
import type { EmployeeSchedule } from '~~/server/utils/schedules'

definePageMeta({ layout: 'panel', middleware: 'schedules' })
useHead({ title: 'Grafiki · Skeddy' })

const route = useRoute()
const [{ data: employees, error: employeesError }, { data: openingHours, error: openingHoursError }] = await Promise.all([
  useFetch('/api/panel/schedules', { default: () => [] }),
  useFetch('/api/opening-hours', { default: () => [] })
])

// Kept in the URL, so a reload or a shared link opens the same employee.
const selectedId = computed({
  get: () => {
    const wanted = route.query.employee
    return employees.value.find(entry => entry.id === wanted)?.id ?? employees.value[0]?.id
  },
  set: id => navigateTo({ query: { ...route.query, employee: id } }, { replace: true })
})
const employeeItems = computed(() => employees.value.map(entry => ({
  label: `${entry.name} ${entry.last_name}`,
  value: entry.id,
  suffix: entry.active ? undefined : 'Nieaktywny'
})))

const { data: schedule, error: scheduleError } = await useFetch<EmployeeSchedule>(() => `/api/panel/schedules/${selectedId.value}`, {
  immediate: !!selectedId.value,
  watch: [selectedId]
})
// The previous employee's schedule stays loaded until the picked one arrives; it must not be shown meanwhile.
const current = computed(() => schedule.value?.employee.id === selectedId.value ? schedule.value : undefined)
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold">
        Grafiki
      </h1>
      <USelectMenu
        v-if="employees.length"
        v-model="selectedId"
        :items="employeeItems"
        value-key="value"
        :search-input="false"
        aria-label="Pracownik"
        icon="i-lucide-user"
        class="w-64"
      >
        <template #item-trailing="{ item }">
          <UBadge v-if="item.suffix" :label="item.suffix" color="neutral" variant="subtle" size="sm" />
        </template>
      </USelectMenu>
    </div>

    <UAlert v-if="employeesError || openingHoursError || scheduleError" color="error" variant="soft" icon="i-lucide-circle-alert" title="Nie udało się wczytać grafiku. Odśwież stronę." />

    <UEmpty v-else-if="!employees.length" icon="i-lucide-calendar-clock" title="Nie ma jeszcze pracowników" description="Grafik ustawisz po dodaniu pracownika." />

    <EmployeeScheduleEditor v-else-if="current" :key="current.employee.id" :schedule="current" :opening-hours="openingHours" />

    <p v-else class="flex items-center gap-2 text-muted" role="status">
      <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
      Wczytywanie grafiku...
    </p>
  </div>
</template>
