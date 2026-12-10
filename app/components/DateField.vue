<script setup lang="ts">
import { parseDate } from '@internationalized/date'

defineOptions({ inheritAttrs: false })

/** The earliest date that can be picked, "YYYY-MM-DD". */
const props = defineProps<{ min?: string }>()

/** "YYYY-MM-DD", or an empty string while the date is incomplete. */
const model = defineModel<string>({ required: true })
const native = prefersNativePickers()

const date = computed({
  get: () => isDate(model.value) ? parseDate(model.value) : undefined,
  set: (value) => {
    model.value = value?.toString() ?? ''
  }
})
const minValue = computed(() => props.min ? parseDate(props.min) : undefined)
</script>

<template>
  <UInput v-if="native" v-model="model" type="date" :min="min" v-bind="$attrs" />
  <UInputDate v-else v-model="date" :min-value="minValue" locale="pl-PL" v-bind="$attrs" />
</template>
