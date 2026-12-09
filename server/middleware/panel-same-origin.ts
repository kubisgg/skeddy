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
  // Browsers send Sec-Fetch-Site; Origin covers older ones. A request with neither is not from a browser
  // page, so it cannot carry a forged cookie.
  const sameOrigin = fetchSite ? fetchSite === 'same-origin' : !origin || hostOf(origin) === getRequestHost(event)
  if (!sameOrigin) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Cross-site request refused' })
  }
})

function hostOf(origin: string) {
  try {
    return new URL(origin).host
  } catch {
    return undefined
  }
}
