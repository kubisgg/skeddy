<template>
  <UDashboardGroup>
    <UDashboardPanel>
      <template #header>
        <UDashboardNavbar :toggle="false">
          <!-- The title slot renders an h1, and the page already has its own. -->
          <template #left>
            <span class="text-2xl font-extrabold tracking-tighter text-primary">skeddy</span>
          </template>

          <template #right>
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
