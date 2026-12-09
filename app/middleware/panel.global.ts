const passwordPage = '/panel/password-required'

// Guards every /panel page, so a new page cannot forget the session check or the forced password change.
// fatal: true shows the error page on in-app navigation too; without it the navigation is silently cancelled.
export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path !== '/panel' && !to.path.startsWith('/panel/')) {
    return
  }

  // The client throws on network failures and returns HTTP errors; either way the session is unknown, not missing.
  const result = await authClient.getSession().catch(() => null)
  if (!result || result.error) {
    return abortNavigation(createError({ statusCode: 503, statusMessage: 'Service Unavailable', message: 'Could not check the session', fatal: true }))
  }
  if (!result.data) {
    return navigateTo('/login')
  }

  if (result.data.user.must_change_password) {
    return to.path === passwordPage ? undefined : navigateTo(passwordPage)
  }
  if (to.path === passwordPage) {
    return navigateTo('/panel')
  }

  try {
    usePanelAccess().value = await $fetch('/api/panel/me')
  } catch {
    return abortNavigation(createError({ statusCode: 503, statusMessage: 'Service Unavailable', message: 'Could not load the panel access', fatal: true }))
  }
})
