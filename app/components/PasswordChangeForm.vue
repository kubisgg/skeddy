<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

const emit = defineEmits<{ changed: [] }>()

const state = reactive({ currentPassword: '', newPassword: '', repeatPassword: '' })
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
  } else if (newPassword === values.currentPassword) {
    errors.push({ name: 'newPassword', message: 'Nowe hasło musi się różnić od obecnego' })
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
    const { error: changeError } = await authClient.changePassword({
      currentPassword: state.currentPassword,
      newPassword: state.newPassword,
      revokeOtherSessions: true
    })
    if (changeError) {
      error.value = changeError.code === 'INVALID_PASSWORD'
        ? 'Obecne hasło jest nieprawidłowe'
        : 'Nie udało się zmienić hasła. Spróbuj ponownie.'
      return
    }
    emit('changed')
  } catch {
    error.value = 'Nie udało się zmienić hasła. Spróbuj ponownie.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UForm :state="state" :validate="validate" class="flex flex-col gap-4" @submit="submit">
    <UFormField label="Obecne hasło" name="currentPassword" required>
      <UInput v-model="state.currentPassword" type="password" autocomplete="current-password" class="w-full" />
    </UFormField>

    <UFormField label="Nowe hasło" name="newPassword" required :help="`Co najmniej ${minPasswordLength} znaków.`">
      <UInput v-model="state.newPassword" type="password" autocomplete="new-password" class="w-full" />
    </UFormField>

    <UFormField label="Powtórz nowe hasło" name="repeatPassword" required>
      <UInput v-model="state.repeatPassword" type="password" autocomplete="new-password" class="w-full" />
    </UFormField>

    <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" :title="error" role="alert" />

    <UButton type="submit" label="Zmień hasło" icon="i-lucide-key-round" block :loading="loading" />
  </UForm>
</template>
