// Shared by the auth config and the CLI scripts, so a bad value is rejected before any prompt or database write.
// The lengths match Better Auth's defaults, which its admin create-user endpoint does not apply on its own.
export const minPasswordLength = 8
export const maxPasswordLength = 128

export function emailProblem(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : 'Enter a valid email address.'
}

export function passwordProblem(password: string) {
  if (password.length < minPasswordLength) {
    return `Password must have at least ${minPasswordLength} characters.`
  }
  if (password.length > maxPasswordLength) {
    return `Password must have at most ${maxPasswordLength} characters.`
  }
}

/** Better Auth stores several roles as a comma-separated string, e.g. "user,admin". */
export function isAdmin(role: string | null | undefined) {
  return role?.split(',').some(entry => entry.trim() === 'admin') ?? false
}
