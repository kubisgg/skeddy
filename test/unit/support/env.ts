import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const testSecret = 'test-secret-that-is-long-enough-for-better-auth'
export const testOrigin = 'http://localhost:3000'

/** Points the database at a fresh temporary file; returns its path. */
export function useTempDatabase() {
  const path = join(mkdtempSync(join(tmpdir(), 'skeddy-test-')), 'nested', 'skeddy.sqlite')
  process.env.DATABASE_PATH = path
  return path
}

export function useAuthEnv() {
  process.env.BETTER_AUTH_SECRET = testSecret
  process.env.BETTER_AUTH_URL = testOrigin
  return useTempDatabase()
}
