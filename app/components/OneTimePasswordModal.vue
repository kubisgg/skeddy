<script setup lang="ts">
defineProps<{ employeeName: string, password: string }>()
const open = defineModel<boolean>('open', { required: true })

const toast = useToast()
const copied = ref(false)

// No await before copyText: its plain HTTP fallback only works inside the click itself.
async function copy(password: string) {
  if (await copyText(password)) {
    copied.value = true
  } else {
    toast.add({ title: 'Nie udało się skopiować. Zaznacz hasło i skopiuj je ręcznie.', color: 'error', icon: 'i-lucide-circle-alert' })
  }
}

watch(open, () => {
  copied.value = false
})
</script>

<template>
  <UModal
    v-model:open="open"
    :title="`Hasło dla: ${employeeName}`"
    description="Przekaż je pracownikowi. Po zamknięciu tego okna nie da się go już wyświetlić. Przy pierwszym logowaniu pracownik ustawi własne hasło."
    :dismissible="false"
  >
    <template #body>
      <div class="flex flex-wrap items-center gap-3">
        <code class="flex-1 rounded-md bg-elevated px-3 py-2 text-center font-mono text-lg tracking-wider text-highlighted select-all" data-testid="one-time-password">{{ password }}</code>
        <UButton
          :label="copied ? 'Skopiowano' : 'Kopiuj'"
          :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
          :color="copied ? 'success' : 'neutral'"
          variant="outline"
          @click="copy(password)"
        />
      </div>
    </template>

    <template #footer>
      <UButton label="Gotowe" class="ml-auto" @click="open = false" />
    </template>
  </UModal>
</template>
