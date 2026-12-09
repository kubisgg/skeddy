<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

const emit = defineEmits<{ changed: [] }>()

const state = reactive({ newPassword: '', repeatPassword: '' })
const loading = ref(false)
const error = ref('')

function validate(values: Partial<typeof state>): FormError[] {
  const errors: FormError[] = []
  const newPassword = values.newPassword ?? ''
  if (passwordProblem(newPassword)) {
    errors.push({
      name: 'newPassword',
      message: newPassword.length < minPasswordLength
        ? `Hasło musi mieć co najmniej ${minPasswordLength} znaków`
        : `Hasło może mieć najwyżej ${maxPasswordLength} znaków`
    })
  }
  if (values.repeatPassword !== newPassword) {
    errors.push({ name: 'repeatPassword', message: 'Hasła się różnią' })
  }
  return errors
}

async function submit() {
  loading.value = true
  error.value = ''
  try {
    await $fetch('/api/panel/password', { method: 'POST', body: { new_password: state.newPassword } })
    emit('changed')
  } catch (failure) {
    error.value = (failure as { data?: { data?: { code?: string } } }).data?.data?.code === 'SAME_PASSWORD'
      ? 'Nowe hasło musi się różnić od tymczasowego'
      : 'Nie udało się ustawić hasła. Spróbuj ponownie.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UForm :state="state" :validate="validate" class="relative flex flex-col gap-4" @submit="submit">
    <UFormField label="Nowe hasło" name="newPassword" required :help="`Co najmniej ${minPasswordLength} znaków.`">
      <UInput v-model="state.newPassword" type="password" autocomplete="new-password" class="w-full" />
    </UFormField>

    <UFormField label="Powtórz nowe hasło" name="repeatPassword" required>
      <UInput v-model="state.repeatPassword" type="password" autocomplete="new-password" class="w-full" />
    </UFormField>

    <UButton type="submit" label="Ustaw hasło" icon="i-lucide-key-round" block :loading="loading" />

    <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" :title="error" role="alert" class="absolute inset-x-0 top-full mt-4" />
  </UForm>
</template>
