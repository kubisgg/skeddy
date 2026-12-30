<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

const props = defineProps<{ minutes: number }>()

const state = reactive<{ visit_break_minutes?: number | null }>({ visit_break_minutes: props.minutes })
const saving = ref(false)
const toast = useToast()

function validate(): FormError[] {
  return isVisitBreak(state.visit_break_minutes)
    ? []
    : [{ name: 'visit_break_minutes', message: `Podaj od 0 do ${visitBreakLimits.max} minut, co ${visitBreakLimits.step}` }]
}

async function save() {
  saving.value = true
  try {
    await $fetch('/api/panel/settings/visit-break', { method: 'PUT', body: state })
    toast.add({ title: 'Zapisano przerwę między wizytami', color: 'success', icon: 'i-lucide-check' })
  } catch {
    toast.add({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UForm :state="state" :validate="validate" :disabled="saving" @submit="save">
    <UFormField label="Długość przerwy (min)" name="visit_break_minutes" help="0 oznacza wizyty jedna po drugiej. Umówione wizyty się nie zmienią.">
      <UInputNumber v-model="state.visit_break_minutes" :min="0" :max="visitBreakLimits.max" :step="visitBreakLimits.step" class="w-40" />
    </UFormField>

    <div class="mt-4 flex justify-end border-t border-default pt-4">
      <UButton type="submit" label="Zapisz" :loading="saving" />
    </div>
  </UForm>
</template>
