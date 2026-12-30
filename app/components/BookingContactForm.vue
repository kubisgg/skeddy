<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { PublicService } from '~~/server/utils/services'

const props = defineProps<{
  service: PublicService
  employee: { id: string, name: string }
  date: string
  startTime: string
  attemptId: string
}>()

const emit = defineEmits<{
  booked: [confirmation: BookingConfirmation]
  back: []
  /** The time is no longer free, so retrying cannot help. */
  taken: []
  /** The service or the employee left the offer, or the service's price or duration changed. */
  gone: []
}>()

// Owned by the dialog, so the details survive going back to the times.
const contact = defineModel<BookingContact>('contact', { required: true })
// The dialog stays open and keeps this form mounted while saving, so a late response still reaches it.
const saving = defineModel<boolean>('saving', { default: false })
/** A request failed without a clear refusal, so the visit may be booked and only a retry can tell. */
const unanswered = defineModel<boolean>('unanswered', { default: false })
// The model only changes once the parent renders again, too late to stop a second submit right after the first.
let sending = false
const failed = ref(false)

const form = useTemplateRef('form')
const firstInput = useTemplateRef('firstInput')
const submitButton = useTemplateRef('submitButton')

const requiredMessages: Record<keyof BookingContact, string> = {
  client_name: 'Podaj imię',
  client_last_name: 'Podaj nazwisko',
  client_phone: 'Podaj numer telefonu',
  client_email: 'Podaj adres e-mail'
}

const invalidMessages: Record<keyof BookingContact, string> = {
  client_name: `Maksymalnie ${bookingTextLimits.client_name} znaków`,
  client_last_name: `Maksymalnie ${bookingTextLimits.client_last_name} znaków`,
  client_phone: 'Podaj 9 cyfr albo numer z kodem kraju, np. +49',
  client_email: 'Podaj poprawny adres e-mail'
}

type BookingIssues = NonNullable<ReturnType<typeof parseBookingInput>['issues']>

function isContactField(field: string): field is keyof BookingContact {
  return field in requiredMessages
}

function toFormErrors(issues: BookingIssues = []): FormError[] {
  return issues.flatMap(({ field, code }) => isContactField(field)
    ? [{ name: field, message: code === 'required' ? requiredMessages[field] : invalidMessages[field] }]
    : [])
}

function validate(values: Partial<BookingContact>) {
  return toFormErrors(parseBookingContact(values).issues)
}

// Screen readers read the message with the field it describes, once the field points at it.
async function focusFirstError() {
  await nextTick()
  const id = form.value?.getErrors()[0]?.id
  if (id) document.getElementById(id)?.focus()
}

async function submit() {
  const { data } = parseBookingContact(contact.value)
  if (sending || !data) return
  sending = true
  saving.value = true
  failed.value = false
  let fieldErrors: FormError[] = []
  try {
    const body: BookingInput = { service_id: props.service.id, employee_id: props.employee.id, date: props.date, start_time: props.startTime, price: props.service.price, duration_minutes: props.service.duration_minutes, attempt_id: props.attemptId, ...data }
    // Not annotated: $fetch would infer its result from the annotation and hide a mismatch with the API.
    const confirmation = await $fetch('/api/bookings', { method: 'POST', body })
    emit('booked', confirmation)
    return
  } catch (error) {
    const failure = error as { statusCode?: number, data?: { data?: { issues?: BookingIssues } } }
    if (failure.statusCode === 409) return emit('taken')
    if (failure.statusCode === 404) return emit('gone')
    if (failure.statusCode === 400) fieldErrors = toFormErrors(failure.data?.data?.issues)
    failed.value = !fieldErrors.length
    if (failed.value) unanswered.value = true
  } finally {
    sending = false
    saving.value = false
  }
  // Disabling the form while saving dropped the focus; it can only return once the form is enabled again.
  await nextTick()
  if (failed.value) {
    submitButton.value?.$el.focus()
  } else {
    form.value?.setErrors(fieldErrors)
    focusFirstError()
  }
}

onMounted(() => firstInput.value?.inputRef?.focus())
</script>

<template>
  <!-- `saving` disables the fields instead of the form's own loading state, which ends too late to restore the focus.
       Without `novalidate` the browser stops a bad email with its own message and hides the other errors. -->
  <UForm
    ref="form"
    :state="contact"
    :validate="validate"
    :loading-auto="false"
    :disabled="saving"
    novalidate
    class="flex flex-1 flex-col gap-4"
    @submit="submit"
    @error="focusFirstError"
  >
    <div class="grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem] sm:items-start sm:gap-8">
      <BookingSummary class="sm:order-last" :service="service.name" :employee="employee.name" :date="date" :time="startTime" :price="service.price" />

      <div class="flex flex-col gap-4">
        <UFormField label="Imię" name="client_name" required>
          <UInput ref="firstInput" v-model="contact.client_name" autocomplete="given-name" class="w-full" />
        </UFormField>
        <UFormField label="Nazwisko" name="client_last_name" required>
          <UInput v-model="contact.client_last_name" autocomplete="family-name" class="w-full" />
        </UFormField>
        <UFormField label="Telefon" name="client_phone" required>
          <UInput v-model="contact.client_phone" type="tel" autocomplete="tel" placeholder="np. 600 700 800" class="w-full" />
        </UFormField>
        <UFormField label="E-mail" name="client_email" required>
          <UInput v-model="contact.client_email" type="email" autocomplete="email" class="w-full" />
        </UFormField>
      </div>
    </div>

    <UAlert
      v-if="failed"
      color="error"
      variant="soft"
      icon="i-lucide-circle-alert"
      title="Nie wiemy, czy wizyta się zapisała. Spróbuj ponownie, żeby to sprawdzić."
      role="alert"
    />

    <div class="mt-auto flex flex-wrap justify-end gap-2 border-t border-default pt-4">
      <UButton label="Zmień termin" color="neutral" variant="outline" :disabled="saving || unanswered" @click="emit('back')" />
      <UButton ref="submitButton" type="submit" label="Umów wizytę" :loading="saving" />
    </div>
  </UForm>
</template>
