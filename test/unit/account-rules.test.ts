import { describe, expect, it } from 'vitest'
import { emailProblem, isAdmin, lastNameProblem, maxPasswordLength, minPasswordLength, passwordProblem } from '../../shared/utils/account-rules.ts'

describe('emailProblem', () => {
  it.each(['admin@skeddy.local', 'first.last+tag@example.com', "o'brien@mail.example.pl", 'Foo@K.example'])('accepts %s', (email) => {
    expect(emailProblem(email)).toBeUndefined()
  })

  it.each(['', 'bad@', '@example.com', 'no-at.example.com', 'first..last@example.test', 'a@b', 'a@b.c', 'a@-b.com', 'a b@example.com', '.a@example.com'])('rejects %j', (email) => {
    expect(emailProblem(email)).toBe('Enter a valid email address.')
  })

  it('limits the length to 254 characters', () => {
    const domain = '@example.com'
    const longest = 'x'.repeat(254 - domain.length) + domain
    expect(emailProblem(longest)).toBeUndefined()
    expect(emailProblem(`x${longest}`)).toBe('Enter a valid email address.')
  })
})

describe('passwordProblem', () => {
  it('matches the Better Auth defaults', () => {
    expect([minPasswordLength, maxPasswordLength]).toEqual([8, 128])
  })

  it('rejects passwords shorter than the minimum', () => {
    expect(passwordProblem('')).toBe('Password must have at least 8 characters.')
    expect(passwordProblem('a'.repeat(7))).toBe('Password must have at least 8 characters.')
  })

  it('accepts both length limits', () => {
    expect(passwordProblem('a'.repeat(8))).toBeUndefined()
    expect(passwordProblem('a'.repeat(128))).toBeUndefined()
  })

  it('rejects passwords longer than the maximum', () => {
    expect(passwordProblem('a'.repeat(129))).toBe('Password must have at most 128 characters.')
  })
})

describe('lastNameProblem', () => {
  it.each(['Kowalski', ' Nowak ', 'Ż'])('accepts %j', (lastName) => {
    expect(lastNameProblem(lastName)).toBeUndefined()
  })

  it.each([undefined, null, '', '   ', '\t\n', 0, 42, {}, ['Nowak'], true])('rejects %j', (lastName) => {
    expect(lastNameProblem(lastName)).toBe('last_name must be a non-empty string.')
  })
})

describe('isAdmin', () => {
  it.each(['admin', 'user,admin', 'admin,user'])('accepts %j', (role) => {
    expect(isAdmin(role)).toBe(true)
  })

  // Better Auth splits roles without trimming, so "user, admin" is not an admin there either.
  it.each([null, undefined, '', 'user', 'administrator', 'user, admin', 'Admin', 'superadmin'])('rejects %j', (role) => {
    expect(isAdmin(role)).toBe(false)
  })
})
