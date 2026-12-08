<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'

const state = reactive({ email: '', password: '' })
const loading = ref(false)
const error = ref('')

async function submit(event: FormSubmitEvent<typeof state>) {
  loading.value = true

  try {
    const { data, error: signInError } = await authClient.signIn.email(event.data)

    if (signInError) {
      error.value = signInError.status === 401
        ? 'Nieprawidłowy email lub hasło'
        : 'Nie udało się zalogować. Spróbuj ponownie.'
      return
    }

    // Only admins have a panel for now; other accounts would land on a 403 page.
    if (data.user.role !== 'admin') {
      await signOut()
      error.value = 'To konto nie ma dostępu do panelu'
      return
    }

    await navigateTo('/panel')
  } catch {
    // Network failures, or a failed sign-out of a non-admin account (its session would otherwise stay open).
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
