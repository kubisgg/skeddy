<script setup lang="ts">
import type { Salon } from '~/composables/useSalonOffer'
import type { WeekdayHours } from '~~/shared/utils/schedule-rules'

const props = defineProps<{ salon: Omit<Salon, 'services'>, openingHours: WeekdayHours[], openingHoursError?: boolean }>()

const week = computed(() => weekdayNames.map((day, weekday) => {
  const open = props.openingHours.find(entry => entry.weekday === weekday)
  return { day, hours: open ? `${open.start_time}–${open.end_time}` : 'Zamknięte' }
}))

const SALON_TIME_ZONE = 'Europe/Warsaw'
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const weekdayFormatter = new Intl.DateTimeFormat('en-US', { timeZone: SALON_TIME_ZONE, weekday: 'short' })

function salonWeekdayIndex() {
  return WEEKDAYS.indexOf(weekdayFormatter.format(new Date()))
}

const todayIndex = ref<number | null>(null)
let refreshTimer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  todayIndex.value = salonWeekdayIndex()
  refreshTimer = setInterval(() => {
    todayIndex.value = salonWeekdayIndex()
  }, 60_000)
})

onBeforeUnmount(() => clearInterval(refreshTimer))
</script>

<template>
  <UCard as="aside" variant="soft" aria-label="Informacje o zakładzie" :ui="{ body: 'divide-y divide-accented py-1 sm:py-1' }">
    <section class="py-5">
      <h2 class="mb-2 font-bold text-highlighted">
        O zakładzie
      </h2>
      <p class="leading-relaxed">
        {{ salon.description }}
      </p>
    </section>

    <section class="py-5">
      <h2 class="mb-2 font-bold text-highlighted">
        Adres
      </h2>
      <address class="not-italic leading-relaxed">
        {{ salon.address.street }}<br>
        {{ salon.address.postalCode }} {{ salon.address.city }}
      </address>
    </section>

    <section class="py-5">
      <h2 class="mb-2 font-bold text-highlighted">
        Godziny otwarcia
      </h2>
      <p v-if="openingHoursError" class="text-muted" role="alert">
        Nie udało się wczytać godzin otwarcia. Odśwież stronę.
      </p>
      <dl v-else>
        <div
          v-for="(entry, index) in week"
          :key="entry.day"
          class="flex justify-between gap-4 py-1.5"
          :class="{ 'font-bold text-primary': index === todayIndex }"
        >
          <dt class="flex items-center gap-2">
            {{ entry.day }}
            <UBadge v-if="index === todayIndex" label="dziś" size="sm" />
          </dt>
          <dd>{{ entry.hours }}</dd>
        </div>
      </dl>
    </section>
  </UCard>
</template>
