/**
 * Returns BETTER_AUTH_URL when set, and requires it in production so Better Auth
 * derives the Secure cookie flag from the real origin instead of assuming HTTPS.
 */
export function resolveAuthUrl() {
  const raw = process.env.BETTER_AUTH_URL?.trim()
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('BETTER_AUTH_URL is not set. Set it to the app origin (http:// or https://) in production.')
    }
    return undefined
  }
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('BETTER_AUTH_URL must be a valid http:// or https:// URL.')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('BETTER_AUTH_URL must be a valid http:// or https:// URL.')
  }
  return raw
}
