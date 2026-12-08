<template>
  <UHeader to="/" :toggle="false">
    <template #title>
      <span class="text-2xl font-extrabold tracking-tighter text-primary">skeddy</span>
    </template>

    <template #right>
      <UButton to="/login" label="Zaloguj się" icon="i-lucide-circle-user" color="neutral" variant="outline" />
    </template>
  </UHeader>
</template>
