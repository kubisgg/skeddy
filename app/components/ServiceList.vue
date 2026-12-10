<script setup lang="ts">
import type { PublicEmployee } from '~~/server/utils/employees'
import type { PublicService } from '~~/server/utils/services'

const props = defineProps<{ services: PublicService[], employees: PublicEmployee[], error?: boolean, employeesError?: boolean }>()

// The dialog keeps its content after closing, so the closing animation does not show another service.
const booking = ref<PublicService>()
const bookingOpen = ref(false)
// Bumped on every open, so the dialog starts clean and loads fresh times even for the same service.
const bookingKey = ref(0)

function book(service: PublicService) {
  booking.value = service
  bookingKey.value++
  bookingOpen.value = true
}

const query = ref('')

const visibleServices = computed(() => {
  const needle = normalizeForSearch(query.value)
  if (!needle) return props.services
  return props.services.filter(service => normalizeForSearch(service.name).includes(needle))
})

function pluralizeServices(count: number) {
  if (count === 1) return 'usługa'
  const lastDigit = count % 10
  const lastTwo = count % 100
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'usługi'
  return 'usług'
}

const resultLabel = computed(() => {
  const count = visibleServices.value.length
  return `${count} ${pluralizeServices(count)}`
})
</script>

<template>
  <section aria-labelledby="services-title">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h2 id="services-title" class="text-3xl font-extrabold tracking-tight text-highlighted">
        Usługi
      </h2>
      <UInput
        v-if="services.length && !error"
        v-model="query"
        type="search"
        icon="i-lucide-search"
        size="lg"
        placeholder="Szukaj usługi"
        aria-label="Szukaj usługi po nazwie"
        autocomplete="off"
        class="w-full sm:w-72"
      />
    </div>

    <p v-if="error" class="mt-4 text-muted" role="alert">
      Nie udało się wczytać usług. Odśwież stronę.
    </p>

    <p v-else-if="!services.length" class="mt-4 text-muted">
      Ten salon nie ma jeszcze dodanych usług.
    </p>

    <template v-else>
      <p class="mt-2 mb-3 text-sm text-muted" aria-live="polite">
        {{ resultLabel }}
      </p>

      <ul v-if="visibleServices.length" class="divide-y divide-default border-y border-default">
        <li v-for="service in visibleServices" :key="service.id" class="flex items-center justify-between gap-3 py-4 sm:gap-6">
          <div>
            <h3 class="text-[1.0625rem] font-medium leading-snug text-highlighted">
              {{ service.name }}
            </h3>
            <p class="mt-1 text-sm text-muted">
              {{ formatDuration(service.duration_minutes) }}
            </p>
          </div>
          <div class="flex items-center gap-2.5 sm:gap-4">
            <p class="text-[1.0625rem] font-bold whitespace-nowrap text-highlighted">
              {{ formatPrice(service.price) }}
            </p>
            <UButton label="Umów" :aria-label="`Umów: ${service.name}`" @click="book(service)" />
          </div>
        </li>
      </ul>

      <UEmpty
        v-else
        icon="i-lucide-search-x"
        title="Brak pasujących usług"
        :description="`Żadna usługa nie pasuje do „${query.trim()}”. Sprawdź pisownię albo wpisz krótszą frazę.`"
        :actions="[{ label: 'Wyczyść wyszukiwanie', color: 'neutral', variant: 'outline', onClick: () => { query = '' } }]"
        variant="soft"
      />
    </template>

    <ServiceAvailability
      v-if="booking"
      :key="bookingKey"
      v-model:open="bookingOpen"
      :service="booking"
      :employees="employees"
      :employees-error="employeesError"
    />
  </section>
</template>
