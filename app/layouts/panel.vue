<script setup lang="ts">
const session = authClient.useSession()

async function signOut() {
  await authClient.signOut()
  await navigateTo('/login')
}
</script>

<template>
  <UDashboardGroup>
    <UDashboardPanel>
      <template #header>
        <UDashboardNavbar :toggle="false">
          <template #title>
            <NuxtLink to="/" class="text-2xl font-extrabold tracking-tighter text-primary">skeddy</NuxtLink>
          </template>

          <template #right>
            <span class="hidden text-sm text-muted sm:inline">{{ session.data?.user.name }} {{ session.data?.user.last_name }}</span>
            <UButton label="Wyloguj" icon="i-lucide-log-out" color="neutral" variant="outline" @click="signOut" />
          </template>
        </UDashboardNavbar>
      </template>

      <template #body>
        <slot />
      </template>
    </UDashboardPanel>
  </UDashboardGroup>
</template>
