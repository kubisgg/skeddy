// Runs after panel.global.ts, which has loaded the access of the signed-in staff member.
export default defineNuxtRouteMiddleware(() => {
  if (!usePanelAccess().value?.permissions.includes('schedules')) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Access denied', fatal: true }))
  }
})
