<script setup lang="ts">
import type { TimeRange } from '~~/shared/utils/schedule-rules'

definePageMeta({ layout: 'panel', middleware: 'admin' })
useHead({ title: 'Ustawienia salonu · Skeddy' })

const toast = useToast()
const { data: openingHours, error } = await useFetch('/api/opening-hours')
const saving = ref(false)
// Bumped after saving, so the form starts again from what the server stored.
const formKey = ref(0)

async function save(week: (TimeRange | null)[]) {
  saving.value = true
  try {
    openingHours.value = await $fetch('/api/panel/settings/opening-hours', { method: 'PUT', body: week })
    formKey.value++
    toast.add({ title: 'Zapisano godziny otwarcia', color: 'success', icon: 'i-lucide-check' })
  } catch {
    toast.add({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-3xl space-y-6">
    <h1 class="text-2xl font-semibold">
      Ustawienia salonu
    </h1>

    <UPageCard title="Godziny otwarcia" description="Klienci widzą je na stronie salonu i mogą się umówić tylko w tych godzinach." variant="subtle">
      <UAlert v-if="error || !openingHours" color="error" variant="soft" icon="i-lucide-circle-alert" title="Nie udało się wczytać godzin otwarcia. Odśwież stronę." />
      <WeekHoursEditor v-else :key="formKey" :hours="openingHours" open-label="Otwarte" closed-label="Zamknięte" :saving="saving" @save="save" />
    </UPageCard>
  </div>
</template>
