<script setup lang="ts">
import type { EmployeeSchedule } from '~~/server/utils/schedules'
import type { DateHours, TimeRange, WeekdayHours } from '~~/shared/utils/schedule-rules'

// The page mounts one editor per employee, keyed by their id. Picking another employee unmounts this one with
// its dialogs and pending results, so nothing here can reach the next employee's schedule.
const props = defineProps<{ schedule: EmployeeSchedule, openingHours: WeekdayHours[] }>()

const toast = useToast()
// Each response replaces only the part its request changed: a slower week save must not drop an override saved
// in the meantime, nor the other way round.
const schedule = ref(props.schedule)
const employee = props.schedule.employee
const base = `/api/panel/schedules/${employee.id}`
const fullName = `${employee.name} ${employee.last_name}`

// Bumped after the week is saved, so the form starts again from what the server stored. Saving an override
// leaves it alone, so unsaved weekly hours survive.
const weekKey = ref(0)
const weekSaving = ref(false)

async function saveWeek(week: (TimeRange | null)[]) {
  weekSaving.value = true
  try {
    const saved = await $fetch<EmployeeSchedule>(`${base}/work-hours`, { method: 'PUT', body: week })
    schedule.value = { ...schedule.value, work_hours: saved.work_hours }
    weekKey.value++
    toast.add({ title: `Zapisano godziny: ${fullName}`, color: 'success', icon: 'i-lucide-check' })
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
  schedule.value = { ...schedule.value, schedule_overrides: saved.schedule_overrides }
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

async function remove() {
  removeLoading.value = true
  try {
    const saved = await $fetch<EmployeeSchedule>(`${base}/overrides/${removing.value!.date}`, { method: 'DELETE' })
    schedule.value = { ...schedule.value, schedule_overrides: saved.schedule_overrides }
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
    <UAlert
      v-if="!employee.active"
      color="neutral"
      variant="subtle"
      icon="i-lucide-user-x"
      :title="`${fullName} jest nieaktywny`"
      description="Grafik nie pojawi się na stronie salonu, dopóki pracownik nie zostanie aktywowany."
    />

    <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <UPageCard title="Godziny tygodniowe" variant="subtle">
        <WeekHoursEditor :key="weekKey" :hours="schedule.work_hours" :opening-hours="openingHours" open-label="Pracuje" closed-label="Wolne" :saving="weekSaving" @save="saveWeek" />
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
        <OverrideList :overrides="schedule.schedule_overrides">
          <template #actions="{ override }">
            <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`Edytuj wyjątek: ${formatDate(override.date)}`" @click="openForm(override)" />
            <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" size="sm" :aria-label="`Usuń wyjątek: ${formatDate(override.date)}`" @click="askToRemove(override)" />
          </template>
        </OverrideList>
      </UPageCard>
    </div>

    <UModal v-model:open="formModalOpen" :close="{ disabled: formSaving }" :title="editing ? `Edycja wyjątku: ${formatDate(editing.date)}` : `Nowy wyjątek: ${fullName}`">
      <template #body>
        <OverrideForm
          :key="formKey"
          v-model:saving="formSaving"
          :employee-id="employee.id"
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
