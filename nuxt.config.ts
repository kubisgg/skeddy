// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui'],
  devtools: { enabled: true },
  app: {
    head: {
      htmlAttrs: { lang: 'pl' },
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }
      ]
    }
  },
  css: ['~/assets/css/main.css'],
  ui: {
    colorMode: false
  },
  // Public salon pages stay server-rendered; login and the staff panel run as an SPA.
  routeRules: {
    '/login': { ssr: false },
    '/panel/**': { ssr: false }
  },
  compatibilityDate: '2025-07-15',
  typescript: {
    tsConfig: {
      compilerOptions: { noUnusedLocals: true, noUnusedParameters: true }
    },
    nodeTsConfig: {
      include: ['../scripts/**/*', '../test/unit/**/*', '../test/e2e/**/*', '../vitest.config.ts', '../playwright.config.ts']
    }
  },
  eslint: {
    config: {
      stylistic: { commaDangle: 'never', braceStyle: '1tbs' }
    }
  },
  icon: {
    clientBundle: { scan: true }
  }
})
