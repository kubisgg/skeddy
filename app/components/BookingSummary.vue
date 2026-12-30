<script setup lang="ts">
defineProps<{ service: string, employee: string, date: string, time: string, price: number }>()
</script>

<template>
  <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-md bg-elevated p-3 text-sm [&_dd]:font-medium [&_dd]:text-highlighted [&_dt]:text-muted">
    <dt>Usługa</dt>
    <dd>{{ service }}</dd>
    <dt>Pracownik</dt>
    <dd>{{ employee }}</dd>
    <dt>Data</dt>
    <dd>{{ formatDate(date) }}</dd>
    <dt>Godzina</dt>
    <dd>{{ time }}</dd>
    <dt>Cena</dt>
    <dd>{{ formatPrice(price) }}</dd>
  </dl>
</template>
