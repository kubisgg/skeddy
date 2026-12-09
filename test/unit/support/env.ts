import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { inject, vi } from 'vitest'

export const testSecret = 'test-secret-that-is-long-enough-for-better-auth'
export const testOrigin = 'http://localhost:3000'

export function tempDir() {
  return mkdtempSync(join(inject('tempRoot'), 'dir-'))
}

/** Points the database at a fresh temporary file in a directory that does not exist yet; returns its path. */
export function useTempDatabase() {
  const path = join(tempDir(), 'nested', 'skeddy.sqlite')
  vi.stubEnv('DATABASE_PATH', path)
  return path
}

export function useAuthEnv() {
  vi.stubEnv('BETTER_AUTH_SECRET', testSecret)
  vi.stubEnv('BETTER_AUTH_URL', testOrigin)
  return useTempDatabase()
}
