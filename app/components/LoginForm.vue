<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'

const state = reactive({ email: '', password: '' })
const loading = ref(false)
const error = ref('')

function signInErrorMessage({ status, code }: { status: number, code?: string }) {
  if (status === 401) {
    return 'Nieprawidłowy email lub hasło'
  }
  // The server reports a deactivated account only after a correct password, so this does not reveal which accounts exist.
  if (code === 'BANNED_USER') {
    return 'Konto jest nieaktywne. Skontaktuj się z właścicielem salonu.'
  }
  return 'Nie udało się zalogować. Spróbuj ponownie.'
}

async function submit(event: FormSubmitEvent<typeof state>) {
  loading.value = true

  try {
    const { error: signInError } = await authClient.signIn.email(event.data)

    if (signInError) {
      error.value = signInErrorMessage(signInError)
      return
    }

    await navigateTo('/panel')
  } catch {
    error.value = 'Nie udało się zalogować. Spróbuj ponownie.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UForm :state="state" class="relative flex flex-col gap-4" @submit="submit">
    <UFormField label="Email" name="email" required>
      <UInput v-model="state.email" type="email" autocomplete="email" required size="lg" class="w-full" />
    </UFormField>

    <UFormField label="Hasło" name="password" required>
      <UInput v-model="state.password" type="password" autocomplete="current-password" required size="lg" class="w-full" />
    </UFormField>

    <UButton type="submit" label="Zaloguj się" icon="i-lucide-log-in" size="lg" block :loading="loading" />

    <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" :title="error" role="alert" class="absolute inset-x-0 top-full mt-4" />
  </UForm>
</template>
