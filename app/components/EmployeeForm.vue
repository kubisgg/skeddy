<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { PanelEmployee } from '~~/server/utils/employees'

const props = defineProps<{
  employee?: PanelEmployee
  categories: { id: number, name: string }[]
  /** The signed-in owner editing their own profile, who resets their password in the settings instead. */
  isSelf?: boolean
}>()

const emit = defineEmits<{
  saved: [result: { employee: PanelEmployee, password?: string }]
  cancel: []
  resetPassword: []
}>()

const permissionItems: { value: Permission, label: string, description: string }[] = [
  { value: 'services', label: 'Usługi', description: 'Dodawanie i edycja usług oraz cennika' },
  { value: 'bookings', label: 'Rezerwacje', description: 'Rezerwacje wszystkich pracowników' },
  { value: 'schedules', label: 'Grafiki', description: 'Grafiki wszystkich pracowników' }
]

const requiredMessages: Record<keyof typeof employeeTextLimits | 'email', string> = {
  name: 'Podaj imię',
  last_name: 'Podaj nazwisko',
  email: 'Podaj adres e-mail',
  job_title: 'Podaj stanowisko'
}

const state = reactive<EmployeeInput>({
  name: props.employee?.name ?? '',
  last_name: props.employee?.last_name ?? '',
  email: props.employee?.email ?? '',
  job_title: props.employee?.job_title ?? '',
  category_ids: props.employee?.categories.map(category => category.id) ?? [],
  active: props.employee?.active ?? true,
  permissions: [...props.employee?.permissions ?? []]
})

const categoryItems = computed(() => props.categories.map(category => ({ label: category.name, value: category.id })))
const form = useTemplateRef('form')
// The page keeps the modal open while saving: once the form unmounts, a late response, and the new password
// in it, can no longer reach the page.
const saving = defineModel<boolean>('saving', { default: false })
const confirmingDeactivation = ref(false)
const toast = useToast()

function validate(values: Partial<EmployeeInput>): FormError[] {
  return (parseEmployeeInput(values).issues ?? []).map(({ field, code }) => {
    if (code === 'required') {
      return { name: field, message: requiredMessages[field as keyof typeof requiredMessages] }
    }
    if (code === 'too_long') {
      return { name: field, message: `Maksymalnie ${employeeTextLimits[field as keyof typeof employeeTextLimits]} znaków` }
    }
    return { name: field, message: field === 'email' ? 'Podaj poprawny adres e-mail' : 'Nieprawidłowa wartość' }
  })
}

async function save() {
  saving.value = true
  try {
    const result = props.employee
      ? { employee: await $fetch(`/api/panel/employees/${props.employee.id}`, { method: 'PATCH', body: state }) }
      : await $fetch('/api/panel/employees', { method: 'POST', body: state })
    emit('saved', result)
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 409) {
      form.value?.setErrors([{ name: 'email', message: 'Ten adres e-mail ma już inne konto' }], 'email')
    } else {
      toast.add({ title: 'Nie udało się zapisać zmian. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
    }
  } finally {
    saving.value = false
    confirmingDeactivation.value = false
  }
}

function submit() {
  if (props.employee?.active && !state.active) {
    confirmingDeactivation.value = true
    return
  }
  save()
}

const deactivationDescription = computed(() => props.employee?.is_admin
  ? 'Zniknie ze strony salonu i nie będzie przyjmować nowych rezerwacji.'
  : 'Zniknie ze strony salonu i nie będzie przyjmować nowych rezerwacji. Konto zostanie zablokowane, a otwarte sesje zakończone.')
</script>

<template>
  <!-- Without `novalidate` the browser stops a bad email with its own message and hides the other errors. -->
  <UForm ref="form" :state="state" :validate="validate" novalidate class="flex flex-col gap-4" @submit="submit">
    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Imię" name="name" required>
        <UInput v-model="state.name" autocomplete="off" class="w-full" />
      </UFormField>
      <UFormField label="Nazwisko" name="last_name" required>
        <UInput v-model="state.last_name" autocomplete="off" class="w-full" />
      </UFormField>
    </div>

    <UFormField label="E-mail" name="email" required :help="employee ? undefined : 'Na ten adres pracownik będzie się logował.'">
      <UInput v-model="state.email" type="email" autocomplete="off" class="w-full" />
    </UFormField>

    <UFormField label="Stanowisko" name="job_title" required>
      <UInput v-model="state.job_title" placeholder="np. Barber" autocomplete="off" class="w-full" />
    </UFormField>

    <UFormField label="Kategorie" name="category_ids">
      <USelectMenu v-model="state.category_ids" :items="categoryItems" value-key="value" multiple :search-input="false" placeholder="Wybierz kategorie" class="w-full" />
    </UFormField>

    <UFormField v-if="!employee?.is_admin" label="Uprawnienia" name="permissions">
      <UCheckboxGroup v-model="state.permissions" :items="permissionItems" />
    </UFormField>

    <UFormField name="active">
      <USwitch v-model="state.active" label="Aktywny" :description="employee?.is_admin ? 'Przyjmuje rezerwacje.' : 'Przyjmuje rezerwacje i może się logować do panelu.'" />
    </UFormField>

    <div class="flex flex-wrap items-center gap-2 border-t border-default pt-4">
      <UButton v-if="employee && !isSelf" label="Zresetuj hasło" icon="i-lucide-key-round" color="neutral" variant="ghost" :disabled="saving" @click="emit('resetPassword')" />
      <div class="ml-auto flex gap-2">
        <UButton label="Anuluj" color="neutral" variant="outline" :disabled="saving" @click="emit('cancel')" />
        <UButton type="submit" :label="employee ? 'Zapisz' : 'Dodaj pracownika'" :loading="saving" />
      </div>
    </div>

    <ConfirmDialog
      v-model:open="confirmingDeactivation"
      :title="`Dezaktywować: ${state.name} ${state.last_name}?`"
      :description="deactivationDescription"
      confirm-label="Dezaktywuj"
      :loading="saving"
      @confirm="save"
    />
  </UForm>
</template>
