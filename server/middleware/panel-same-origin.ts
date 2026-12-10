import { resolveAuthUrl } from '../utils/auth-url.ts'

// The session cookie is SameSite=Lax, which still lets another service on the same host (any port) post to
// the panel with the owner's cookie. Better Auth checks the origin only on /api/auth, so every panel write
// is checked here, before any route runs.
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

export default defineEventHandler((event) => {
  if (safeMethods.has(event.method) || !event.path.startsWith('/api/panel/')) {
    return
  }
  const fetchSite = getRequestHeader(event, 'sec-fetch-site')
  const origin = getRequestHeader(event, 'origin')
  // Browsers send Sec-Fetch-Site only to HTTPS and localhost, so over plain HTTP Origin decides. A request
  // with neither is not from a browser page, so it cannot carry a forged cookie.
  const sameOrigin = fetchSite ? fetchSite === 'same-origin' : !origin || isOwnOrigin(origin, getRequestHost(event))
  if (!sameOrigin) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Cross-site request refused' })
  }
})

function isOwnOrigin(origin: string, requestHost: string) {
  const parsed = URL.canParse(origin) ? new URL(origin) : undefined
  if (!parsed) {
    return false
  }
  // The origins Better Auth trusts for sign-in (exact entries; its wildcard patterns are not supported here).
  // A reverse proxy may rewrite Host, so Host decides only without a URL, i.e. in development.
  const authUrl = resolveAuthUrl()
  if (!authUrl) {
    return parsed.host === requestHost
  }
  const trusted = [authUrl, ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '').split(',')]
  return trusted.some(entry => originOf(entry.trim()) === parsed.origin)
}

// Other schemes have the opaque origin "null", which a request from a sandboxed frame or a file would match.
function originOf(url: string) {
  const parsed = URL.canParse(url) ? new URL(url) : undefined
  return parsed?.protocol === 'http:' || parsed?.protocol === 'https:' ? parsed.origin : undefined
}
