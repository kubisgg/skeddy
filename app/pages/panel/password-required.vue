<script setup lang="ts">
definePageMeta({ layout: 'panel-bare' })
useHead({ title: 'Nowe hasło · Skeddy' })

async function done() {
  await navigateTo('/panel')
}
</script>

<template>
  <div class="mx-auto w-full max-w-sm py-8">
    <h1 class="mb-2 text-2xl font-semibold text-highlighted">
      Ustaw nowe hasło, aby kontynuować
    </h1>
    <p class="mb-6 text-muted">
      Konto ma hasło tymczasowe od właściciela salonu.
    </p>

    <PasswordChangeForm @changed="done" />
  </div>
</template>
