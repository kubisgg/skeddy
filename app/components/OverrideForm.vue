<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { EmployeeSchedule } from '~~/server/utils/schedules'
import type { DateHours, WeekdayHours } from '~~/shared/utils/schedule-rules'

const props = defineProps<{
  employeeId: string
  /** The override being edited; without it the form adds a new one. */
  override?: DateHours
  openingHours: WeekdayHours[]
}>()

const emit = defineEmits<{ saved: [schedule: EmployeeSchedule], cancel: [] }>()

const today = useSalonToday()
const kindItems = [{ label: 'Dzień wolny', value: 'off' }, { label: 'Inne godziny', value: 'hours' }]

const state = reactive({
  date: props.override?.date ?? '',
  kind: props.override && !props.override.start_time ? 'off' : 'hours',
  start_time: props.override?.start_time ?? '10:00',
  end_time: props.override?.end_time ?? '18:00'
})

const body = computed<DateHours>(() => state.kind === 'off'
  ? { date: state.date, start_time: null, end_time: null }
  : { date: state.date, start_time: state.start_time, end_time: state.end_time })

const form = useTemplateRef('form')
const saving = defineModel<boolean>('saving', { default: false })
const toast = useToast()

const messages = {
  date: { invalid: 'Podaj datę', past: 'Wybierz dzisiejszą lub późniejszą datę' },
  hours: { invalid: 'Podaj obie godziny', order: 'Koniec musi być po początku' }
} as const

function validate(): FormError[] {
  return (parseOverrideInput(body.value, today.value).issues ?? []).map(({ field, code }) => ({
    name: field,
    message: (messages[field] as Record<string, string>)[code]!
  }))
}

// Errors show only after a save attempt, so a half-typed date does not flash an error and shift the form.
const attempted = ref(false)

const warningHours = computed(() => {
  const { date, start_time, end_time } = body.value
  if (!isDate(date) || !start_time || !end_time || timeRangeProblem(start_time, end_time)) {
    return undefined
  }
  return { hours: { start_time, end_time }, weekday: weekdayOf(date) }
})

async function submit() {
  saving.value = true
  const base = `/api/panel/schedules/${props.employeeId}/overrides`
  try {
    const schedule = props.override
      ? await $fetch<EmployeeSchedule>(`${base}/${props.override.date}`, { method: 'PUT', body: body.value })
      : await $fetch<EmployeeSchedule>(base, { method: 'POST', body: body.value })
    emit('saved', schedule)
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 409) {
      form.value?.setErrors([{ name: 'date', message: 'Ten dzień ma już wyjątek' }], 'date')
    } else {
      toast.add({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <!-- Without `novalidate` the browser stops a past or half-typed date with its own message instead of ours. -->
  <UForm
    ref="form"
    :state="state"
    :validate="validate"
    :validate-on="attempted ? ['input', 'change', 'blur'] : []"
    novalidate
    class="flex flex-col gap-4"
    @submit="submit"
    @error="attempted = true"
  >
    <UFormField label="Data" name="date" required>
      <DateField v-model="state.date" :min="today" aria-label="Data" class="w-full" />
    </UFormField>

    <URadioGroup v-model="state.kind" :items="kindItems" orientation="horizontal" legend="Rodzaj wyjątku" />

    <UFormField v-if="state.kind === 'hours'" label="Godziny" name="hours">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div class="flex items-center gap-2">
          <TimeField v-model="state.start_time" aria-label="Od" />
          <span class="text-muted" aria-hidden="true">–</span>
          <TimeField v-model="state.end_time" aria-label="Do" />
        </div>
        <OpeningHoursWarning v-if="warningHours" v-bind="warningHours" :opening-hours="openingHours" />
      </div>
    </UFormField>

    <div class="flex justify-end gap-2 border-t border-default pt-4">
      <UButton label="Anuluj" color="neutral" variant="outline" :disabled="saving" @click="emit('cancel')" />
      <UButton type="submit" :label="override ? 'Zapisz' : 'Dodaj wyjątek'" :loading="saving" />
    </div>
  </UForm>
</template>
