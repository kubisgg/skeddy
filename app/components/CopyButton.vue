<script setup lang="ts">
const props = defineProps<{ text: string, label: string, copiedLabel: string, failureMessage: string }>()

const COPIED_FOR_MS = 3000

const toast = useToast()
const copied = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | undefined

function reset() {
  clearTimeout(resetTimer)
  copied.value = false
}

watch(() => props.text, reset)
onBeforeUnmount(reset)

// No await before copyText: its plain HTTP fallback only works inside the click itself.
async function copy() {
  if (await copyText(props.text)) {
    copied.value = true
    clearTimeout(resetTimer)
    resetTimer = setTimeout(reset, COPIED_FOR_MS)
  } else {
    toast.add({ title: props.failureMessage, color: 'error', icon: 'i-lucide-circle-alert' })
  }
}
</script>

<template>
  <UButton
    :color="copied ? 'success' : 'neutral'"
    :variant="copied ? 'subtle' : 'outline'"
    square
    size="lg"
    :aria-label="copied ? copiedLabel : label"
    :title="copied ? copiedLabel : label"
    class="shrink-0 transition-colors duration-200"
    @click="copy"
  >
    <span class="relative size-5" aria-hidden="true">
      <UIcon
        name="i-lucide-copy"
        class="absolute inset-0 size-5 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
        :class="copied ? 'scale-75 opacity-0' : 'scale-100 opacity-100'"
      />
      <UIcon
        name="i-lucide-check"
        class="absolute inset-0 size-5 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
        :class="copied ? 'scale-100 opacity-100' : 'scale-75 opacity-0'"
      />
    </span>
  </UButton>
</template>
