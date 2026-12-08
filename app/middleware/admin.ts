export default defineNuxtRouteMiddleware(async () => {
  const { data: session } = await authClient.getSession()

  if (!session) {
    return navigateTo('/login')
  }

  if (session.user.role !== 'admin') {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied' }))
  }
})
