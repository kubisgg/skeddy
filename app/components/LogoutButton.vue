<script setup lang="ts">
const toast = useToast()

async function logOut() {
  try {
    await signOut()
  } catch {
    toast.add({ title: 'Nie udało się wylogować. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
    return
  }
  await navigateTo('/login')
}
</script>

<template>
  <UButton label="Wyloguj" icon="i-lucide-log-out" color="neutral" variant="outline" @click="logOut" />
</template>
