import { emailProblem } from './account-rules.ts'
import { isDate, isTime } from './schedule-rules.ts'

// Shared by the booking form and the public API, so both accept exactly the same values.
export const bookingTextLimits = { client_name: 50, client_last_name: 50 } as const
/** The longest address email servers accept (RFC 5321). */
const maxEmailLength = 254

export interface BookingContact {
  client_name: string
  client_last_name: string
  /** International format without separators, e.g. "+48600700800". */
  client_phone: string
  client_email: string
}

export interface BookingInput extends BookingContact {
  service_id: number
  employee_id: string
  date: string
  start_time: string
  /** The terms the client saw; the server refuses the booking when the service has changed since. */
  price: number
  duration_minutes: number
  /** From `newAttemptId`; the same for every request the open dialog sends. */
  attempt_id: string
}

/** What the client gets back after booking: the visit as stored, without their contact details. */
export interface BookingConfirmation {
  service: { name: string, duration_minutes: number }
  employee: { name: string, last_name: string }
  date: string
  start_time: string
  end_time: string
  price: number
}

type IssueCode = 'required' | 'too_long' | 'invalid'

interface Issue<Field> {
  field: Field
  code: IssueCode
}

type ParseResult<T> = { data: T, issues?: undefined } | { data?: undefined, issues: Issue<keyof T>[] }

function asRecord(value: unknown) {
  return (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
}

/** Nine digits are a Polish number; any other country needs its code after "+" or "00". */
function normalizePhone(raw: string) {
  const compact = raw.replace(/[\s().-]/g, '').replace(/^00/, '+')
  const phone = /^\d{9}$/.test(compact) ? `+48${compact}` : compact
  const valid = phone.startsWith('+48') ? /^\+48\d{9}$/.test(phone) : /^\+[1-9]\d{7,14}$/.test(phone)
  return valid ? phone : undefined
}

/** Trims the names, normalizes the phone number and lowercases the email, or lists every invalid field. */
export function parseBookingContact(value: unknown): ParseResult<BookingContact> {
  const body = asRecord(value)
  const issues: Issue<keyof BookingContact>[] = []

  function text(field: keyof BookingContact) {
    const raw = body[field]
    const trimmed = typeof raw === 'string' ? raw.trim() : ''
    if (!trimmed) {
      issues.push({ field, code: 'required' })
    }
    return trimmed
  }

  function name(field: keyof typeof bookingTextLimits) {
    const trimmed = text(field)
    if (trimmed.length > bookingTextLimits[field]) {
      issues.push({ field, code: 'too_long' })
    }
    return trimmed
  }

  const client_name = name('client_name')
  const client_last_name = name('client_last_name')
  const rawPhone = text('client_phone')
  const client_phone = normalizePhone(rawPhone)
  if (rawPhone && !client_phone) {
    issues.push({ field: 'client_phone', code: 'invalid' })
  }

  const client_email = text('client_email').toLowerCase()
  if (client_email.length > maxEmailLength || (client_email && emailProblem(client_email))) {
    issues.push({ field: 'client_email', code: 'invalid' })
  }

  return issues.length ? { issues } : { data: { client_name, client_last_name, client_phone: client_phone!, client_email } }
}

/** 128 random bits as hex; `crypto.randomUUID` is missing on pages served over plain HTTP. */
export function newAttemptId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Checks the shape of a booking request; whether the time is free is for the server to decide. */
export function parseBookingInput(value: unknown): ParseResult<BookingInput> {
  const { service_id, employee_id, date, start_time, price, duration_minutes, attempt_id } = asRecord(value)
  const contact = parseBookingContact(value)
  const issues: Issue<keyof BookingInput>[] = []

  if (!Number.isSafeInteger(service_id) || (service_id as number) <= 0) {
    issues.push({ field: 'service_id', code: 'invalid' })
  }
  if (typeof employee_id !== 'string' || !employee_id) {
    issues.push({ field: 'employee_id', code: 'invalid' })
  }
  if (!isDate(date)) {
    issues.push({ field: 'date', code: 'invalid' })
  }
  if (!isTime(start_time)) {
    issues.push({ field: 'start_time', code: 'invalid' })
  }
  if (!Number.isSafeInteger(price)) {
    issues.push({ field: 'price', code: 'invalid' })
  }
  if (!Number.isSafeInteger(duration_minutes)) {
    issues.push({ field: 'duration_minutes', code: 'invalid' })
  }
  if (typeof attempt_id !== 'string' || !/^[0-9a-f]{32}$/.test(attempt_id)) {
    issues.push({ field: 'attempt_id', code: 'invalid' })
  }

  if (contact.issues || issues.length) {
    return { issues: [...issues, ...contact.issues ?? []] }
  }
  return {
    data: {
      service_id: service_id as number,
      employee_id: employee_id as string,
      date: date as string,
      start_time: start_time as string,
      price: price as number,
      duration_minutes: duration_minutes as number,
      attempt_id: attempt_id as string,
      ...contact.data
    }
  }
}
