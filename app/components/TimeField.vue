<script setup lang="ts">
import { Time } from '@internationalized/date'

defineOptions({ inheritAttrs: false })

/** "HH:MM", or an empty string while the time is incomplete. */
const model = defineModel<string>({ required: true })
const native = prefersNativePickers()

const time = computed({
  get: () => isTime(model.value) ? new Time(...model.value.split(':').map(Number) as [number, number]) : undefined,
  set: (value) => {
    model.value = value ? `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}` : ''
  }
})
</script>

<template>
  <UInput v-if="native" v-model="model" type="time" v-bind="$attrs" />
  <UInputTime v-else v-model="time" :hour-cycle="24" granularity="minute" locale="pl-PL" v-bind="$attrs" />
</template>
