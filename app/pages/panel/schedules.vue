<script setup lang="ts">
import type { EmployeeSchedule } from '~~/server/utils/schedules'
import type { DateHours, TimeRange } from '~~/shared/utils/schedule-rules'

definePageMeta({ layout: 'panel', middleware: 'schedules' })
useHead({ title: 'Grafiki · Skeddy' })

const toast = useToast()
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
function fullName(employee: { name: string, last_name: string }) {
  return `${employee.name} ${employee.last_name}`
}

// After picking another employee the previous schedule stays loaded until the new one arrives. Forms show and
// send only the schedule of the picked employee, so they never write one employee's hours to another.
const current = computed(() => schedule.value?.employee.id === selectedId.value ? schedule.value : undefined)

// A response can arrive after another employee was picked; it must not replace that employee's schedule.
function show(saved: EmployeeSchedule) {
  if (saved.employee.id !== selectedId.value) {
    return false
  }
  schedule.value = saved
  return true
}

// Bumped after the week is saved, so the form starts again from what the server stored. Saving an override
// leaves it alone, so unsaved weekly hours survive.
const weekKey = ref(0)
const weekSaving = ref(false)

async function saveWeek(week: (TimeRange | null)[]) {
  weekSaving.value = true
  try {
    const saved = await $fetch<EmployeeSchedule>(`/api/panel/schedules/${current.value!.employee.id}/work-hours`, { method: 'PUT', body: week })
    if (show(saved)) {
      weekKey.value++
    }
    toast.add({ title: `Zapisano godziny: ${fullName(saved.employee)}`, color: 'success', icon: 'i-lucide-check' })
  } catch {
    toast.add({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    weekSaving.value = false
  }
}

// The modal keeps its content after closing, so the closing animation does not show another form.
const editing = ref<DateHours>()
const formOpen = ref(false)
const formKey = ref(0)
const formSaving = ref(false)
const formModalOpen = computed({
  get: () => formOpen.value,
  set: (open) => {
    if (open || !formSaving.value) formOpen.value = open
  }
})

function openForm(override?: DateHours) {
  editing.value = override
  formKey.value++
  formOpen.value = true
}

function overrideSaved(saved: EmployeeSchedule) {
  const added = !editing.value
  show(saved)
  formOpen.value = false
  toast.add({ title: added ? 'Dodano wyjątek' : 'Zapisano wyjątek', color: 'success', icon: 'i-lucide-check' })
}

const removing = ref<DateHours>()
const removeOpen = ref(false)
const removeLoading = ref(false)

function askToRemove(override: DateHours) {
  removing.value = override
  removeOpen.value = true
}

// Switching employees is blocked while a save runs, so its spinner and result stay with the employee it is for.
const busy = computed(() => weekSaving.value || formSaving.value || removeLoading.value)

async function remove() {
  removeLoading.value = true
  try {
    show(await $fetch<EmployeeSchedule>(`/api/panel/schedules/${current.value!.employee.id}/overrides/${removing.value!.date}`, { method: 'DELETE' }))
    removeOpen.value = false
    toast.add({ title: 'Usunięto wyjątek', color: 'success', icon: 'i-lucide-check' })
  } catch {
    toast.add({ title: 'Nie udało się usunąć wyjątku. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    removeLoading.value = false
  }
}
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
        :disabled="busy"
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

    <template v-else-if="current">
      <UAlert
        v-if="!current.employee.active"
        color="neutral"
        variant="subtle"
        icon="i-lucide-user-x"
        :title="`${fullName(current.employee)} jest nieaktywny`"
        description="Grafik nie pojawi się na stronie salonu, dopóki pracownik nie zostanie aktywowany."
      />

      <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <UPageCard title="Godziny tygodniowe" variant="subtle">
          <WeekHoursEditor :key="`${current.employee.id}-${weekKey}`" :hours="current.work_hours" :opening-hours="openingHours" open-label="Pracuje" closed-label="Wolne" :saving="weekSaving" @save="saveWeek" />
        </UPageCard>

        <!-- UPageCard has no slot for header actions, so the title row is built in the body. -->
        <UPageCard variant="subtle" :ui="{ body: 'w-full' }">
          <template #body>
            <div class="flex w-full items-center justify-between gap-4">
              <h2 class="text-base font-semibold text-highlighted">
                Wyjątki
              </h2>
              <UButton label="Dodaj wyjątek" icon="i-lucide-plus" variant="outline" class="shrink-0" @click="openForm()" />
            </div>
          </template>
          <OverrideList :overrides="current.schedule_overrides">
            <template #actions="{ override }">
              <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`Edytuj wyjątek: ${formatDate(override.date)}`" @click="openForm(override)" />
              <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" size="sm" :aria-label="`Usuń wyjątek: ${formatDate(override.date)}`" @click="askToRemove(override)" />
            </template>
          </OverrideList>
        </UPageCard>
      </div>
    </template>

    <UModal v-model:open="formModalOpen" :close="{ disabled: formSaving }" :title="editing ? `Edycja wyjątku: ${formatDate(editing.date)}` : `Nowy wyjątek: ${current ? fullName(current.employee) : ''}`">
      <template #body>
        <OverrideForm
          v-if="current"
          :key="formKey"
          v-model:saving="formSaving"
          :employee-id="current.employee.id"
          :override="editing"
          :opening-hours="openingHours"
          @saved="overrideSaved"
          @cancel="formOpen = false"
        />
      </template>
    </UModal>

    <ConfirmDialog
      v-model:open="removeOpen"
      :title="`Usunąć wyjątek: ${removing ? formatDate(removing.date) : ''}?`"
      description="W tym dniu znów będą obowiązywać godziny tygodniowe."
      confirm-label="Usuń"
      :loading="removeLoading"
      @confirm="remove"
    />
  </div>
</template>
