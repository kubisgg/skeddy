export default defineNuxtRouteMiddleware(async () => {
  const result = await authClient.getSession().catch(() => null)
  // Only admins have a panel; redirecting other signed-in roles would send them to a 403 page.
  if (result?.data && isAdmin(result.data.user.role)) {
    return navigateTo('/panel')
  }
})
