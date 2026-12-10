<script setup lang="ts">
const { salon } = useSalonOffer()
// Independent requests, so the page waits for the slowest one rather than for each in turn.
const [
  { data: services, error: servicesError },
  { data: employees, error: employeesError },
  { data: openingHours, error: openingHoursError }
] = await Promise.all([
  useFetch('/api/services', { default: () => [] }),
  useFetch('/api/employees', { default: () => [] }),
  useFetch('/api/opening-hours', { default: () => [] })
])

useHead({ title: `${salon.name} | Skeddy` })
useSeoMeta({ description: salon.description })
</script>

<template>
  <UContainer as="main" class="grid items-start gap-10 py-6 pb-20 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12 lg:pt-8">
    <div>
      <SalonGallery :photos="salon.photos" />

      <div class="mt-7 mb-10">
        <h1 class="text-4xl font-extrabold leading-none tracking-tighter text-balance text-highlighted sm:text-5xl">
          {{ salon.name }}
        </h1>
        <p class="mt-2.5 text-muted">
          {{ salon.category }}, {{ salon.address.street }}, {{ salon.address.city }}
        </p>
      </div>

      <ServiceList :services="services" :employees="employees" :error="!!servicesError" :employees-error="!!employeesError" />
    </div>

    <div class="grid gap-6">
      <SalonDetails :salon="salon" :opening-hours="openingHours" :opening-hours-error="!!openingHoursError" />
      <!-- Availability depends on the opening hours, so without them the list would show every day as unavailable. -->
      <EmployeeList :employees="employees" :opening-hours="openingHours" :error="!!employeesError || !!openingHoursError" />
    </div>
  </UContainer>
</template>
