// fatal: true shows the error page on in-app navigation too; without it the navigation is silently cancelled.
export default defineNuxtRouteMiddleware(async () => {
  // The client throws on network failures and returns HTTP errors; either way the session is unknown, not missing.
  const result = await authClient.getSession().catch(() => null)
  if (!result || result.error) {
    return abortNavigation(createError({ statusCode: 503, statusMessage: 'Service Unavailable', message: 'Could not check the session', fatal: true }))
  }

  if (!result.data) {
    return navigateTo('/login')
  }

  if (!isAdmin(result.data.user.role)) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied', fatal: true }))
  }
})
