<script setup lang="ts">
defineProps<{ employeeName: string, password: string }>()
const open = defineModel<boolean>('open', { required: true })
// Fires once the closing animation ends, so the parent can drop the password without the content jumping.
const emit = defineEmits<{ closed: [] }>()
</script>

<template>
  <UModal
    v-model:open="open"
    :title="`Hasło dla: ${employeeName}`"
    description="Przekaż je pracownikowi. Po zamknięciu tego okna nie da się go już wyświetlić. Przy pierwszym logowaniu pracownik ustawi własne hasło."
    :dismissible="false"
    @after:leave="emit('closed')"
  >
    <template #body>
      <div class="flex items-center gap-3">
        <code class="flex-1 rounded-md bg-elevated px-3 py-2 text-center font-mono text-lg tracking-wider text-highlighted select-all" data-testid="one-time-password">{{ password }}</code>
        <CopyButton :text="password" label="Kopiuj hasło" copied-label="Skopiowano hasło" failure-message="Nie udało się skopiować. Zaznacz hasło i skopiuj je ręcznie." />
      </div>
    </template>

    <template #footer>
      <UButton label="Gotowe" class="ml-auto" @click="open = false" />
    </template>
  </UModal>
</template>
