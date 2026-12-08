/** Throws when BETTER_AUTH_SECRET is missing, so callers can fail before touching anything. */
export function requireAuthSecret() {
  const secret = process.env.BETTER_AUTH_SECRET?.trim()
  if (!secret) {
    throw new Error('BETTER_AUTH_SECRET is not set. Copy .env.example to .env and set it.')
  }
  return secret
}
