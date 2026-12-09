export default defineNuxtRouteMiddleware(async () => {
  const result = await authClient.getSession().catch(() => null)
  if (result?.data) {
    return navigateTo('/panel')
  }
})
