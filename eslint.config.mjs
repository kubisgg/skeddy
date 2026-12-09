import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  rules: {
    // Templates keep short attribute lists on one line.
    'vue/max-attributes-per-line': 'off',
    '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'avoidEscape' }]
  }
})
