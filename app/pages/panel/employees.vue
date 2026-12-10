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

// Each modal keeps its content after closing, so the closing animation does not show another form or title.
// null means adding a new employee.
const editing = ref<PanelEmployee | null>(null)
const formOpen = ref(false)
// Bumped on every open, so the form starts from fresh values even for the same employee.
const formKey = ref(0)
const formSaving = ref(false)
// Also blocks Escape and clicks outside: the open dialog does not pick up a change of `dismissible`.
const formModalOpen = computed({
  get: () => formOpen.value,
  set: (open) => {
    if (open || !formSaving.value) formOpen.value = open
  }
})

function openForm(employee: PanelEmployee | null) {
  editing.value = employee
  formKey.value++
  formOpen.value = true
}

const revealed = ref<{ name: string, password: string }>()
const revealOpen = ref(false)

function reveal(name: string, password: string) {
  revealed.value = { name, password }
  revealOpen.value = true
}

function fullName(employee: { name: string, last_name: string }) {
  return `${employee.name} ${employee.last_name}`
}

// Only the latest access reload may apply: an older one can finish later, and after leaving the page the
// navigation has loaded the access itself.
let accessRequest = 0
onScopeDispose(() => accessRequest++)

async function saved({ employee, password }: { employee: PanelEmployee, password?: string }) {
  const added = editing.value === null
  formOpen.value = false
  toast.add({ title: added ? `Dodano: ${fullName(employee)}` : `Zapisano zmiany: ${fullName(employee)}`, color: 'success', icon: 'i-lucide-check' })
  if (password) {
    reveal(fullName(employee), password)
  }
  // The owner may have changed their own profile, e.g. deactivated it, which changes what the panel offers them.
  const request = ++accessRequest
  const refreshAccess = employee.id === session.value.data?.user.id
    ? $fetch('/api/panel/me').then((access) => {
        if (request === accessRequest) {
          usePanelAccess().value = access
        }
      }, () => {
        toast.add({ title: 'Nie udało się odświeżyć panelu. Odśwież stronę.', color: 'error', icon: 'i-lucide-circle-alert' })
      })
    : undefined
  await Promise.all([refresh(), refreshAccess])
}

const resetting = ref<PanelEmployee>()
const resetOpen = ref(false)
const resetLoading = ref(false)

function askToReset() {
  resetting.value = editing.value!
  resetOpen.value = true
}

async function resetPassword() {
  const employee = resetting.value!
  resetLoading.value = true
  try {
    const { password } = await $fetch(`/api/panel/employees/${employee.id}/reset-password`, { method: 'POST' })
    resetOpen.value = false
    formOpen.value = false
    toast.add({ title: `Zresetowano hasło: ${fullName(employee)}`, color: 'success', icon: 'i-lucide-check' })
    reveal(fullName(employee), password)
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
      <UButton label="Dodaj pracownika" icon="i-lucide-user-plus" @click="openForm(null)" />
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
        <UButton label="Edytuj" icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`Edytuj: ${fullName(row.original)}`" @click="openForm(row.original)" />
      </template>
    </UTable>

    <UModal v-model:open="formModalOpen" :close="{ disabled: formSaving }" :title="editing ? `Edycja: ${fullName(editing)}` : 'Nowy pracownik'">
      <template #body>
        <EmployeeForm
          :key="formKey"
          v-model:saving="formSaving"
          :employee="editing ?? undefined"
          :categories="categories"
          :is-self="editing?.id === session.data?.user.id"
          @saved="saved"
          @cancel="formOpen = false"
          @reset-password="askToReset"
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

    <!-- Dropping the password once the modal has closed is what makes it visible only once. -->
    <OneTimePasswordModal v-if="revealed" v-model:open="revealOpen" :employee-name="revealed.name" :password="revealed.password" @closed="revealed = undefined" />
  </div>
</template>
