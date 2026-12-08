<script setup lang="ts">
definePageMeta({ layout: 'panel', middleware: 'admin' })
useHead({ title: 'Panel · Skeddy' })

const session = authClient.useSession()
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-semibold">
        Panel administratora
      </h1>
      <p class="text-muted">
        Witaj, {{ session.data?.user.name }}.
      </p>
    </div>

    <UEmpty icon="i-lucide-layout-dashboard" title="Tu będzie dashboard" description="Strona testowa logowania" />
  </div>
</template>
