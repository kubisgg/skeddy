<script setup lang="ts">
definePageMeta({ layout: 'panel' })
useHead({ title: 'Panel · Skeddy' })

const session = authClient.useSession()
const access = usePanelAccess()

const sections = computed(() => [
  ...access.value?.isAdmin
    ? [{ title: 'Pracownicy', description: 'Dodawaj pracowników, zmieniaj ich dane i uprawnienia.', icon: 'i-lucide-users', to: '/panel/employees' }]
    : [],
  ...access.value?.permissions.includes('services')
    ? [{ title: 'Usługi', description: 'Dodawaj usługi, zmieniaj ceny i wycofuj je z oferty.', icon: 'i-lucide-scissors', to: '/panel/services' }]
    : []
])
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-semibold">
        Panel
      </h1>
      <p class="text-muted">
        Witaj, {{ session.data?.user.name }}.
      </p>
    </div>

    <div v-if="sections.length" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <UPageCard v-for="section in sections" :key="section.to" v-bind="section" variant="subtle" />
    </div>

    <UEmpty v-else icon="i-lucide-layout-dashboard" title="Na razie nic tu nie ma" description="Tu pojawią się sekcje panelu, do których masz dostęp." />
  </div>
</template>
