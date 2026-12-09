import { afterEach, describe, expect, it, vi } from 'vitest'
import { generatedPasswordAlphabet, generatePassword } from '../../server/utils/generated-password.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('generatePassword', () => {
  it('uses 32 distinct characters without 0, o, 1 and l', () => {
    expect(generatedPasswordAlphabet).toHaveLength(32)
    expect(new Set(generatedPasswordAlphabet).size).toBe(32)
    expect(generatedPasswordAlphabet).toMatch(/^[a-z2-9]+$/)
    expect(generatedPasswordAlphabet).not.toMatch(/[0o1l]/)
  })

  it('maps 12 random bytes to three groups of four characters', () => {
    const random = vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint8Array).set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 31 + 32 * 7])
      return array
    })
    expect(generatePassword()).toBe('abcd-efgh-ijk9')
    expect(random).toHaveBeenCalledWith(expect.any(Uint8Array))
  })

  it('gives a different password each time', () => {
    const passwords = Array.from({ length: 50 }, generatePassword)
    expect(new Set(passwords).size).toBe(50)
    for (const password of passwords) {
      expect(password).toMatch(/^[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}$/)
    }
  })
})
