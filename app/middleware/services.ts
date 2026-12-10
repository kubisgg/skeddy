// For the service pages; runs after panel.global.ts has loaded the access. The admin has every permission.
export default defineNuxtRouteMiddleware(() => {
  if (!usePanelAccess().value?.permissions.includes('services')) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied', fatal: true }))
  }
})
