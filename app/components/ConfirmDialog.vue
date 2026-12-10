<script setup lang="ts">
const props = defineProps<{ title: string, description: string, confirmLabel: string, loading?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [] }>()

// Stays open while the action runs, so its result cannot act on whatever the user opened next.
// Also blocks Escape and clicks outside: the open dialog does not pick up a change of `dismissible`.
const modalOpen = computed({
  get: () => open.value,
  set: (value) => {
    if (value || !props.loading) open.value = value
  }
})
</script>

<template>
  <UModal v-model:open="modalOpen" :close="{ disabled: loading }" :title="title" :description="description">
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton label="Anuluj" color="neutral" variant="outline" :disabled="loading" @click="modalOpen = false" />
        <UButton :label="confirmLabel" color="error" :loading="loading" @click="emit('confirm')" />
      </div>
    </template>
  </UModal>
</template>
