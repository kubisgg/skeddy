// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  // Public salon pages stay server-rendered; login and the staff panel run as an SPA.
  routeRules: {
    '/login': { ssr: false },
    '/panel/**': { ssr: false }
  },
  app: {
    head: {
      htmlAttrs: { lang: 'pl' }
    }
  },
  ui: {
    colorMode: false
  },
  icon: {
    clientBundle: { scan: true }
  }
})
