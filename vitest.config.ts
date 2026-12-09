import { defineVitestProject } from '@nuxt/test-utils/config'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts'],
          environment: 'node',
          globalSetup: ['test/unit/support/global-setup.ts'],
          unstubEnvs: true
        }
      },
      await defineVitestProject({
        test: {
          name: 'nuxt',
          include: ['test/nuxt/**/*.test.ts'],
          environment: 'nuxt',
          environmentOptions: {
            nuxt: { domEnvironment: 'happy-dom' }
          }
        }
      })
    ],
    coverage: {
      provider: 'v8',
      include: ['app/**/*.{ts,vue}', 'server/**/*.ts', 'shared/**/*.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        'statements': 100,
        'functions': 100,
        'lines': 100,
        // Compiled .vue files carry branches no test can reach, such as the template fallback for
        // auto-imported helpers and the definePageMeta macro, so their branches are not held to 100%.
        '{app,server,shared}/**/*.ts': { 100: true }
      }
    }
  }
})
