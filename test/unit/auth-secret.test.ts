import { afterEach, describe, expect, it } from 'vitest'
import { requireAuthSecret } from '../../server/utils/auth-secret.ts'

const original = process.env.BETTER_AUTH_SECRET

afterEach(() => {
  process.env.BETTER_AUTH_SECRET = original
})

describe('requireAuthSecret', () => {
  it.each([undefined, '', '   \n'])('throws for %j', (value) => {
    if (value === undefined) {
      delete process.env.BETTER_AUTH_SECRET
    } else {
      process.env.BETTER_AUTH_SECRET = value
    }
    expect(() => requireAuthSecret()).toThrow('BETTER_AUTH_SECRET is not set. Copy .env.example to .env and set it.')
  })

  it('returns the trimmed secret', () => {
    process.env.BETTER_AUTH_SECRET = '  s3cret  '
    expect(requireAuthSecret()).toBe('s3cret')
  })
})
