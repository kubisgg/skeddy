<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { PanelEmployee } from '~~/server/utils/employees'

definePageMeta({ layout: 'panel', middleware: 'admin' })
useHead({ title: 'Pracownicy · Skeddy' })

const toast = useToast()
const session = authClient.useSession()
const { data: employees, error, refresh } = await useFetch('/api/panel/employees', { default: () => [] })
const { data: categories } = await useFetch('/api/panel/categories', { default: () => [] })

const columns: TableColumn<PanelEmployee>[] = [
  { id: 'full_name', header: 'Imię i nazwisko' },
  { accessorKey: 'job_title', header: 'Stanowisko' },
  { id: 'categories', header: 'Kategorie' },
  { id: 'status', header: 'Status' },
  { id: 'actions', header: '', meta: { class: { td: 'text-right' } } }
]

// undefined while closed, null when adding a new employee.
const editing = ref<PanelEmployee | null>()
const formOpen = computed({
  get: () => editing.value !== undefined,
  set: (open) => {
    if (!open) editing.value = undefined
  }
})

const revealed = ref<{ name: string, password: string }>()
const revealOpen = computed({
  get: () => revealed.value !== undefined,
  // Dropping the password on close is what makes it visible only once.
  set: (open) => {
    if (!open) revealed.value = undefined
  }
})

function fullName(employee: { name: string, last_name: string }) {
  return `${employee.name} ${employee.last_name}`
}

async function saved({ employee, password }: { employee: PanelEmployee, password?: string }) {
  const added = editing.value === null
  editing.value = undefined
  toast.add({ title: added ? `Dodano: ${fullName(employee)}` : `Zapisano zmiany: ${fullName(employee)}`, color: 'success', icon: 'i-lucide-check' })
  if (password) {
    revealed.value = { name: fullName(employee), password }
  }
  await refresh()
}

const resetting = ref<PanelEmployee>()
const resetOpen = computed({
  get: () => resetting.value !== undefined,
  set: (open) => {
    if (!open) resetting.value = undefined
  }
})
const resetLoading = ref(false)

async function resetPassword() {
  const employee = resetting.value!
  resetLoading.value = true
  try {
    const { password } = await $fetch(`/api/panel/employees/${employee.id}/reset-password`, { method: 'POST' })
    resetting.value = undefined
    editing.value = undefined
    toast.add({ title: `Zresetowano hasło: ${fullName(employee)}`, color: 'success', icon: 'i-lucide-check' })
    revealed.value = { name: fullName(employee), password }
  } catch {
    toast.add({ title: 'Nie udało się zresetować hasła. Spróbuj ponownie.', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    resetLoading.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold">
        Pracownicy
      </h1>
      <UButton label="Dodaj pracownika" icon="i-lucide-user-plus" @click="editing = null" />
    </div>

    <UAlert v-if="error" color="error" variant="soft" icon="i-lucide-circle-alert" title="Nie udało się wczytać pracowników. Odśwież stronę." />

    <UTable v-else :data="employees" :columns="columns" empty="Nie ma jeszcze pracowników.">
      <template #full_name-cell="{ row }">
        <span class="font-medium text-highlighted">{{ fullName(row.original) }}</span>
      </template>
      <template #categories-cell="{ row }">
        <div class="flex flex-wrap gap-1">
          <UBadge v-for="category in row.original.categories" :key="category.id" :label="category.name" color="neutral" variant="outline" size="sm" />
        </div>
      </template>
      <template #status-cell="{ row }">
        <UBadge :label="row.original.active ? 'Aktywny' : 'Nieaktywny'" :color="row.original.active ? 'success' : 'neutral'" variant="subtle" />
      </template>
      <template #actions-cell="{ row }">
        <UButton label="Edytuj" icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`Edytuj: ${fullName(row.original)}`" @click="editing = row.original" />
      </template>
    </UTable>

    <UModal v-model:open="formOpen" :title="editing ? `Edycja: ${fullName(editing)}` : 'Nowy pracownik'">
      <template #body>
        <EmployeeForm
          :employee="editing ?? undefined"
          :categories="categories"
          :is-self="editing?.id === session.data?.user.id"
          @saved="saved"
          @cancel="editing = undefined"
          @reset-password="resetting = editing ?? undefined"
        />
      </template>
    </UModal>

    <ConfirmDialog
      v-model:open="resetOpen"
      :title="`Zresetować hasło: ${resetting ? fullName(resetting) : ''}?`"
      description="Obecne hasło przestanie działać, a otwarte sesje zostaną zakończone. Nowe hasło zobaczysz tylko raz."
      confirm-label="Zresetuj hasło"
      :loading="resetLoading"
      @confirm="resetPassword"
    />

    <OneTimePasswordModal v-if="revealed" v-model:open="revealOpen" :employee-name="revealed.name" :password="revealed.password" />
  </div>
</template>
