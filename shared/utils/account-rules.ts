// Shared by the auth config and the CLI scripts, so a bad value is rejected before any prompt or database write.
// The lengths match Better Auth's defaults, which its admin create-user endpoint does not apply on its own.
export const minPasswordLength = 8
export const maxPasswordLength = 128

// Copy of zod's default email pattern, which Better Auth uses to validate addresses.
const emailPattern = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/

/** The longest address email servers accept (RFC 5321). */
const maxEmailLength = 254

export function emailProblem(email: string) {
  return email.length <= maxEmailLength && emailPattern.test(email) ? undefined : 'Enter a valid email address.'
}

export function passwordProblem(password: string) {
  if (password.length < minPasswordLength) {
    return `Password must have at least ${minPasswordLength} characters.`
  }
  if (password.length > maxPasswordLength) {
    return `Password must have at most ${maxPasswordLength} characters.`
  }
}

export function lastNameProblem(lastName: unknown) {
  return typeof lastName === 'string' && lastName.trim() ? undefined : 'last_name must be a non-empty string.'
}

/** Better Auth stores several roles as a comma-separated string ("user,admin") and splits it without trimming. */
export function isAdmin(role: string | null | undefined) {
  return role?.split(',').includes('admin') ?? false
}
