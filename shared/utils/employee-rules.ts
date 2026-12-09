import { emailProblem } from './account-rules.ts'
import { isPermission, type Permission } from './permissions.ts'

// Shared by the employee form and the panel API, so both accept exactly the same values.
export const employeeTextLimits = { name: 50, last_name: 50, job_title: 80 } as const

export interface EmployeeInput {
  name: string
  last_name: string
  email: string
  job_title: string
  category_ids: number[]
  active: boolean
  permissions: Permission[]
}

type EmployeeField = keyof EmployeeInput
type EmployeeIssueCode = 'required' | 'too_long' | 'invalid'

interface EmployeeIssue {
  field: EmployeeField
  code: EmployeeIssueCode
}

type EmployeeParseResult = { data: EmployeeInput, issues?: undefined } | { data?: undefined, issues: EmployeeIssue[] }

/** Trims the text fields, lowercases the email and drops duplicate ids, or lists every invalid field. */
export function parseEmployeeInput(value: unknown): EmployeeParseResult {
  const body = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const issues: EmployeeIssue[] = []

  function text(field: keyof typeof employeeTextLimits) {
    const raw = body[field]
    const trimmed = typeof raw === 'string' ? raw.trim() : ''
    if (!trimmed) {
      issues.push({ field, code: 'required' })
    } else if (trimmed.length > employeeTextLimits[field]) {
      issues.push({ field, code: 'too_long' })
    }
    return trimmed
  }

  function list<T>(field: 'category_ids' | 'permissions', isItem: (item: unknown) => item is T) {
    const raw = body[field]
    if (!Array.isArray(raw) || !raw.every(isItem)) {
      issues.push({ field, code: 'invalid' })
      return []
    }
    return [...new Set(raw)]
  }

  const name = text('name')
  const last_name = text('last_name')

  const rawEmail = body.email
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : ''
  if (!email) {
    issues.push({ field: 'email', code: 'required' })
  } else if (emailProblem(email)) {
    issues.push({ field: 'email', code: 'invalid' })
  }

  const job_title = text('job_title')
  const category_ids = list('category_ids', (item): item is number => Number.isSafeInteger(item) && (item as number) > 0)

  if (typeof body.active !== 'boolean') {
    issues.push({ field: 'active', code: 'invalid' })
  }
  const permissions = list('permissions', isPermission)

  if (issues.length) {
    return { issues }
  }
  return { data: { name, last_name, email, job_title, category_ids, active: body.active as boolean, permissions } }
}
