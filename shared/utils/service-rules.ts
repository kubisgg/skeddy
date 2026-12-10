// Shared by the service form and the panel API, so both accept exactly the same values.
export const serviceLimits = {
  name: 80,
  maxPrice: 10_000,
  minDuration: 5,
  maxDuration: 480,
  durationStep: 5
} as const

export interface ServiceInput {
  name: string
  category_id: number
  price: number
  duration_minutes: number
  active: boolean
}

type ServiceField = keyof ServiceInput
type ServiceIssueCode = 'required' | 'too_long' | 'invalid'

interface ServiceIssue {
  field: ServiceField
  code: ServiceIssueCode
}

type ServiceParseResult = { data: ServiceInput, issues?: undefined } | { data?: undefined, issues: ServiceIssue[] }

function isWholeNumber(value: unknown): value is number {
  return Number.isSafeInteger(value)
}

/** Trims the name, or lists every invalid field. Empty form inputs arrive as null or undefined and count as missing. */
export function parseServiceInput(value: unknown): ServiceParseResult {
  const body = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const issues: ServiceIssue[] = []

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) {
    issues.push({ field: 'name', code: 'required' })
  } else if (name.length > serviceLimits.name) {
    issues.push({ field: 'name', code: 'too_long' })
  }

  function number(field: 'category_id' | 'price' | 'duration_minutes', isValid: (value: number) => boolean) {
    const raw = body[field]
    if (raw === undefined || raw === null || raw === '') {
      issues.push({ field, code: 'required' })
    } else if (!isWholeNumber(raw) || !isValid(raw)) {
      issues.push({ field, code: 'invalid' })
    }
    return raw as number
  }

  const category_id = number('category_id', id => id > 0)
  const price = number('price', price => price >= 0 && price <= serviceLimits.maxPrice)
  const duration_minutes = number('duration_minutes', minutes => minutes >= serviceLimits.minDuration
    && minutes <= serviceLimits.maxDuration && minutes % serviceLimits.durationStep === 0)

  if (typeof body.active !== 'boolean') {
    issues.push({ field: 'active', code: 'invalid' })
  }

  if (issues.length) {
    return { issues }
  }
  return { data: { name, category_id, price, duration_minutes, active: body.active as boolean } }
}
