<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const session = authClient.useSession()
const access = usePanelAccess()

const navigation = computed(() => {
  // "Moje wizyty" and "Mój grafik" join the personal links with issues #5 and #8.
  const personal: NavigationMenuItem[] = []
  const salon: NavigationMenuItem[] = []
  if (access.value?.isAdmin) {
    salon.push({ label: 'Pracownicy', icon: 'i-lucide-users', to: '/panel/employees' })
  }
  if (access.value?.permissions.includes('services')) {
    salon.push({ label: 'Usługi', icon: 'i-lucide-scissors', to: '/panel/services' })
  }
  return panelNavigation(personal, salon)
})
</script>

<template>
  <UDashboardGroup>
    <UDashboardSidebar>
      <template #header>
        <NuxtLink to="/panel" class="text-2xl font-extrabold tracking-tighter text-primary">skeddy</NuxtLink>
      </template>

      <UNavigationMenu :items="navigation" orientation="vertical" />

      <template #footer>
        <UButton to="/" label="Strona salonu" icon="i-lucide-store" color="neutral" variant="ghost" block class="justify-start" />
      </template>
    </UDashboardSidebar>

    <UDashboardPanel>
      <template #header>
        <UDashboardNavbar>
          <template #right>
            <span class="hidden text-sm text-muted sm:inline">{{ session.data?.user.name }} {{ session.data?.user.last_name }}</span>
            <LogoutButton />
          </template>
        </UDashboardNavbar>
      </template>

      <template #body>
        <slot />
      </template>
    </UDashboardPanel>
  </UDashboardGroup>
</template>
