<script setup lang="ts">
import { parseDate, type DateValue } from '@internationalized/date'

defineOptions({ inheritAttrs: false })

/** The earliest date that can be picked, "YYYY-MM-DD". */
const props = defineProps<{ min?: string }>()

/** "YYYY-MM-DD", or an empty string while the date is incomplete. */
const model = defineModel<string>({ required: true })
const native = prefersNativePickers()
const calendarOpen = ref(false)

const date = computed({
  get: () => isDate(model.value) ? parseDate(model.value) : undefined,
  set: (value?: DateValue) => {
    model.value = value?.toString() ?? ''
  }
})
const minValue = computed(() => props.min ? parseDate(props.min) : undefined)

function pick(value: unknown) {
  date.value = value as DateValue | undefined
  calendarOpen.value = false
}
</script>

<template>
  <UInput v-if="native" v-model="model" type="date" :min="min" v-bind="$attrs" />
  <!-- Clicking the field opens the calendar too; typing into the segments keeps working, as the calendar does not take focus. -->
  <UInputDate v-else v-model="date" :min-value="minValue" locale="pl-PL" v-bind="$attrs" @click="calendarOpen = true">
    <template #trailing>
      <UPopover v-model:open="calendarOpen" :content="{ align: 'end', onOpenAutoFocus: event => event.preventDefault() }">
        <!-- .stop: the field's own click handler would reopen the calendar this button just closed. -->
        <UButton color="neutral" variant="link" size="sm" icon="i-lucide-calendar" aria-label="Wybierz datę w kalendarzu" class="px-0" @click.stop />
        <template #content>
          <UCalendar :model-value="date" :min-value="minValue" locale="pl-PL" :week-starts-on="1" class="p-2" @update:model-value="pick" />
        </template>
      </UPopover>
    </template>
  </UInputDate>
</template>
