// For the employee's own pages; runs after panel.global.ts has loaded the access.
export default defineNuxtRouteMiddleware(() => {
  if (!usePanelAccess().value?.isEmployee) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied', fatal: true }))
  }
})
