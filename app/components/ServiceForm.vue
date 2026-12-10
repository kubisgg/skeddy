<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { PanelService } from '~~/server/utils/services'

const props = defineProps<{
  service?: PanelService
  categories: { id: number, name: string }[]
}>()

const emit = defineEmits<{
  saved: [service: PanelService]
  cancel: []
  archive: []
  /** Someone archived the service while this form was open, so the page should reload its list. */
  outdated: []
}>()

const requiredMessages: Record<keyof ServiceInput, string> = {
  name: 'Podaj nazwę usługi',
  category_id: 'Wybierz kategorię',
  price: 'Podaj cenę',
  duration_minutes: 'Podaj czas trwania',
  active: 'Nieprawidłowa wartość'
}

const invalidMessages: Record<keyof ServiceInput, string> = {
  name: `Maksymalnie ${serviceLimits.name} znaków`,
  category_id: 'Wybierz kategorię z listy',
  price: `Podaj pełne złote od 0 do ${serviceLimits.maxPrice}`,
  duration_minutes: `Podaj od ${serviceLimits.minDuration} do ${serviceLimits.maxDuration} minut, co ${serviceLimits.durationStep}`,
  active: 'Nieprawidłowa wartość'
}

// Number fields start empty for a new service, so the owner has to enter them rather than accept a guess.
const state = reactive<{ name: string, category_id?: number, price?: number | null, duration_minutes?: number | null, active: boolean }>({
  name: props.service?.name ?? '',
  category_id: props.service?.category_id,
  price: props.service?.price,
  duration_minutes: props.service?.duration_minutes,
  active: props.service?.active ?? true
})

const categoryItems = computed(() => props.categories.map(category => ({ label: category.name, value: category.id })))
const form = useTemplateRef('form')
// The page keeps the modal open while saving, so a late response still reaches it.
const saving = defineModel<boolean>('saving', { default: false })
const confirmingDeactivation = ref(false)
const toast = useToast()

function validate(values: typeof state): FormError[] {
  return (parseServiceInput(values).issues ?? []).map(({ field, code }) => ({
    name: field,
    message: code === 'required' ? requiredMessages[field] : invalidMessages[field]
  }))
}

async function save() {
  saving.value = true
  try {
    const service = props.service
      ? await $fetch(`/api/panel/services/${props.service.id}`, { method: 'PATCH', body: state })
      : await $fetch('/api/panel/services', { method: 'POST', body: state })
    emit('saved', service)
  } catch (error) {
    const failure = error as { statusCode?: number, data?: { data?: { field?: string } } }
    if (failure.data?.data?.field === 'category_id') {
      form.value?.setErrors([{ name: 'category_id', message: 'Tej kategorii już nie ma. Wybierz inną.' }], 'category_id')
    } else if (failure.statusCode === 409) {
      // Only an archived service refuses an edit; retrying would fail the same way.
      toast.add({ title: 'Tę usługę ktoś w międzyczasie zarchiwizował.', description: 'Znajdziesz ją w zakładce Archiwum.', color: 'warning', icon: 'i-lucide-archive' })
      emit('outdated')
    } else {
      toast.add({ title: 'Nie udało się zapisać usługi. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
    }
  } finally {
    saving.value = false
    confirmingDeactivation.value = false
  }
}

function submit() {
  if (props.service?.active && !state.active) {
    confirmingDeactivation.value = true
    return
  }
  save()
}
</script>

<template>
  <UForm ref="form" :state="state" :validate="validate" class="flex flex-col gap-4" @submit="submit">
    <UFormField label="Nazwa" name="name" required>
      <UInput v-model="state.name" placeholder="np. Strzyżenie męskie" autocomplete="off" class="w-full" />
    </UFormField>

    <UFormField label="Kategoria" name="category_id" required help="Usługę wykonają pracownicy z tą kategorią.">
      <USelect v-model="state.category_id" :items="categoryItems" placeholder="Wybierz kategorię" class="w-full" />
    </UFormField>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Cena (zł)" name="price" required>
        <UInputNumber v-model="state.price" :min="0" :max="serviceLimits.maxPrice" :step="1" placeholder="np. 80" class="w-full" />
      </UFormField>
      <UFormField label="Czas trwania (min)" name="duration_minutes" required>
        <UInputNumber
          v-model="state.duration_minutes"
          :min="serviceLimits.minDuration"
          :max="serviceLimits.maxDuration"
          :step="serviceLimits.durationStep"
          placeholder="np. 45"
          class="w-full"
        />
      </UFormField>
    </div>

    <UFormField name="active">
      <USwitch v-model="state.active" label="Aktywna" description="Widoczna w ofercie salonu i dostępna do rezerwacji." />
    </UFormField>

    <div class="flex flex-wrap items-center gap-2 border-t border-default pt-4">
      <UButton v-if="service" label="Archiwizuj" icon="i-lucide-archive" color="neutral" variant="ghost" :disabled="saving" @click="emit('archive')" />
      <div class="ml-auto flex gap-2">
        <UButton label="Anuluj" color="neutral" variant="outline" :disabled="saving" @click="emit('cancel')" />
        <UButton type="submit" :label="service ? 'Zapisz' : 'Dodaj usługę'" :loading="saving" />
      </div>
    </div>

    <ConfirmDialog
      v-model:open="confirmingDeactivation"
      :title="`Dezaktywować: ${state.name}?`"
      description="Usługa zniknie z oferty salonu i nie będzie można jej zarezerwować. Możesz ją później aktywować ponownie."
      confirm-label="Dezaktywuj"
      :loading="saving"
      @confirm="save"
    />
  </UForm>
</template>
