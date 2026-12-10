<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { PanelService } from '~~/server/utils/services'

definePageMeta({ layout: 'panel', middleware: 'services' })
useHead({ title: 'Usługi · Skeddy' })

const toast = useToast()
const { data: services, error, refresh } = await useFetch('/api/panel/services', { default: () => [] })
const { data: categories, error: categoriesError } = await useFetch('/api/panel/categories', { default: () => [] })

// Archived services leave the main list, so the salon's current offer is not buried under old ones.
const current = computed(() => services.value.filter(service => !service.archived_at))
const archived = computed(() => services.value.filter(service => service.archived_at))

const tab = ref<'current' | 'archive'>('current')
const tabs = computed(() => [
  { label: 'Usługi', value: 'current', icon: 'i-lucide-scissors', badge: { label: String(current.value.length), color: 'neutral' as const, variant: 'subtle' as const } },
  { label: 'Archiwum', value: 'archive', icon: 'i-lucide-archive', badge: { label: String(archived.value.length), color: 'neutral' as const, variant: 'subtle' as const } }
])

const columns: TableColumn<PanelService>[] = [
  { accessorKey: 'name', header: 'Nazwa' },
  { accessorKey: 'category', header: 'Kategoria' },
  { id: 'duration', header: 'Czas trwania' },
  { id: 'price', header: 'Cena', meta: { class: { th: 'text-right', td: 'text-right' } } },
  { id: 'status', header: 'Status' },
  { id: 'actions', header: '', meta: { class: { td: 'text-right' } } }
]

const archiveColumns: TableColumn<PanelService>[] = [
  { accessorKey: 'name', header: 'Nazwa' },
  { accessorKey: 'category', header: 'Kategoria' },
  { id: 'price', header: 'Cena', meta: { class: { th: 'text-right', td: 'text-right' } } },
  { id: 'archived_at', header: 'Zarchiwizowano' },
  { id: 'actions', header: '', meta: { class: { td: 'text-right' } } }
]

const archivedDate = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeZone: 'Europe/Warsaw' })

// The modal keeps its content after closing, so the closing animation does not show another form.
// null means adding a new service.
const editing = ref<PanelService | null>(null)
const formOpen = ref(false)
// Bumped on every open, so the form starts from fresh values even for the same service.
const formKey = ref(0)
const formSaving = ref(false)
// Also blocks Escape and clicks outside: the open dialog does not pick up a change of `dismissible`.
const formModalOpen = computed({
  get: () => formOpen.value,
  set: (open) => {
    if (open || !formSaving.value) formOpen.value = open
  }
})

function openForm(service: PanelService | null) {
  editing.value = service
  formKey.value++
  formOpen.value = true
}

async function saved(service: PanelService) {
  const added = editing.value === null
  formOpen.value = false
  toast.add({ title: added ? `Dodano: ${service.name}` : `Zapisano zmiany: ${service.name}`, color: 'success', icon: 'i-lucide-check' })
  await refresh()
}

async function outdated() {
  formOpen.value = false
  await refresh()
}

const archiving = ref<PanelService>()
const archiveOpen = ref(false)
const archiveLoading = ref(false)
// Rows whose restore request is running; each one finishes on its own.
const restoringIds = ref(new Set<number>())

// 409: someone else archived or restored the service first, so retrying would fail the same way.
function isConflict(error: unknown) {
  return (error as { statusCode?: number }).statusCode === 409
}

function changedMeanwhile(service: PanelService) {
  toast.add({ title: `Usługę „${service.name}” ktoś w międzyczasie zmienił.`, description: 'Lista została odświeżona.', color: 'warning', icon: 'i-lucide-refresh-cw' })
}

// Asked from the edit form; the confirmation opens on top of it.
function askToArchive() {
  archiving.value = editing.value!
  archiveOpen.value = true
}

async function archive() {
  const service = archiving.value!
  archiveLoading.value = true
  try {
    await $fetch(`/api/panel/services/${service.id}/archive`, { method: 'POST' })
    archiveOpen.value = false
    formOpen.value = false
    toast.add({ title: `Zarchiwizowano: ${service.name}`, description: 'Znajdziesz ją w zakładce Archiwum.', color: 'success', icon: 'i-lucide-archive' })
    await refresh()
  } catch (error) {
    if (!isConflict(error)) {
      toast.add({ title: 'Nie udało się zarchiwizować usługi. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
      return
    }
    archiveOpen.value = false
    formOpen.value = false
    changedMeanwhile(service)
    await refresh()
  } finally {
    archiveLoading.value = false
  }
}

async function restore(service: PanelService) {
  if (restoringIds.value.has(service.id)) return
  restoringIds.value.add(service.id)
  try {
    await $fetch(`/api/panel/services/${service.id}/restore`, { method: 'POST' })
    toast.add({ title: `Przywrócono: ${service.name}`, description: 'Usługa jest nieaktywna. Włącz ją w edycji, gdy ma wrócić do oferty.', color: 'success', icon: 'i-lucide-archive-restore' })
    await refresh()
  } catch (error) {
    if (!isConflict(error)) {
      toast.add({ title: 'Nie udało się przywrócić usługi. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
      return
    }
    changedMeanwhile(service)
    await refresh()
  } finally {
    restoringIds.value.delete(service.id)
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold">
        Usługi
      </h1>
      <UButton label="Dodaj usługę" icon="i-lucide-plus" @click="openForm(null)" />
    </div>

    <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" title="Nie udało się wczytać usług. Odśwież stronę." />

    <template v-else>
      <UAlert
        v-if="categoriesError"
        color="warning"
        variant="soft"
        icon="i-lucide-triangle-alert"
        title="Nie udało się wczytać kategorii. Odśwież stronę, zanim dodasz lub zmienisz usługę."
      />

      <UTabs v-model="tab" :items="tabs" :content="false" variant="link" />

      <UTable v-if="tab === 'current'" :data="current" :columns="columns" empty="Nie ma jeszcze usług.">
        <template #name-cell="{ row }">
          <span class="font-medium text-highlighted">{{ row.original.name }}</span>
        </template>
        <template #duration-cell="{ row }">
          {{ formatDuration(row.original.duration_minutes) }}
        </template>
        <template #price-cell="{ row }">
          <span class="whitespace-nowrap">{{ formatPrice(row.original.price) }}</span>
        </template>
        <template #status-cell="{ row }">
          <UBadge :label="row.original.active ? 'Aktywna' : 'Nieaktywna'" :color="row.original.active ? 'success' : 'neutral'" variant="subtle" />
        </template>
        <template #actions-cell="{ row }">
          <UButton label="Edytuj" icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`Edytuj: ${row.original.name}`" @click="openForm(row.original)" />
        </template>
      </UTable>

      <UTable v-else :data="archived" :columns="archiveColumns" empty="Archiwum jest puste.">
        <template #name-cell="{ row }">
          <span class="font-medium text-highlighted">{{ row.original.name }}</span>
        </template>
        <template #price-cell="{ row }">
          <span class="whitespace-nowrap">{{ formatPrice(row.original.price) }}</span>
        </template>
        <template #archived_at-cell="{ row }">
          {{ archivedDate.format(new Date(row.original.archived_at!)) }}
        </template>
        <template #actions-cell="{ row }">
          <UButton
            label="Przywróć"
            icon="i-lucide-archive-restore"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="`Przywróć: ${row.original.name}`"
            :loading="restoringIds.has(row.original.id)"
            @click="restore(row.original)"
          />
        </template>
      </UTable>
    </template>

    <UModal v-model:open="formModalOpen" :close="{ disabled: formSaving }" :title="editing ? `Edycja: ${editing.name}` : 'Nowa usługa'">
      <template #body>
        <ServiceForm
          :key="formKey"
          v-model:saving="formSaving"
          :service="editing ?? undefined"
          :categories="categories"
          @saved="saved"
          @cancel="formOpen = false"
          @archive="askToArchive"
          @outdated="outdated"
        />
      </template>
    </UModal>

    <ConfirmDialog
      v-model:open="archiveOpen"
      :title="`Zarchiwizować: ${archiving?.name ?? ''}?`"
      description="Usługa zniknie z oferty salonu i z listy usług. Znajdziesz ją w zakładce Archiwum, skąd możesz ją przywrócić."
      confirm-label="Archiwizuj"
      :loading="archiveLoading"
      @confirm="archive"
    />
  </div>
</template>
