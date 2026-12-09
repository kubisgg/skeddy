import { describe, expect, it, vi } from 'vitest'
import { requireAuthSecret } from '../../server/utils/auth-secret.ts'

describe('requireAuthSecret', () => {
  it.each([undefined, '', '   \n'])('throws for %j', (value) => {
    vi.stubEnv('BETTER_AUTH_SECRET', value)
    expect(() => requireAuthSecret()).toThrow('BETTER_AUTH_SECRET is not set. Copy .env.example to .env and set it.')
  })

  it('returns the trimmed secret', () => {
    vi.stubEnv('BETTER_AUTH_SECRET', '  s3cret  ')
    expect(requireAuthSecret()).toBe('s3cret')
  })
})
