import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTempDatabase } from './support/env.ts'

async function loadDb() {
  return await import('../../server/utils/db.ts')
}

beforeEach(() => {
  vi.resetModules()
})

afterEach(() => {
  vi.doUnmock('drizzle-orm/better-sqlite3/migrator')
})

describe('databasePath', () => {
  it('defaults to data/skeddy.sqlite in the working directory', async () => {
    vi.stubEnv('DATABASE_PATH', undefined)
    const { databasePath } = await loadDb()
    expect(databasePath()).toBe(resolve('data/skeddy.sqlite'))
  })

  it('resolves DATABASE_PATH against the working directory', async () => {
    vi.stubEnv('DATABASE_PATH', 'tmp/other.sqlite')
    const { databasePath } = await loadDb()
    expect(databasePath()).toBe(resolve('tmp/other.sqlite'))
  })
})

describe('useDb', () => {
  it('creates the directory, applies the migration and reuses the connection', async () => {
    const path = useTempDatabase()
    const { useDb } = await loadDb()

    const db = useDb()
    expect(existsSync(path)).toBe(true)
    expect(useDb()).toBe(db)

    const sqlite = new Database(path, { readonly: true })
    const tables = sqlite.prepare(`select name from sqlite_master where type = 'table' and name not like '\\_%' escape '\\' and name != 'sqlite_sequence' order by name`).pluck().all()
    const journalMode = sqlite.pragma('journal_mode', { simple: true })
    sqlite.close()
    expect(tables).toEqual(['account', 'booking', 'category', 'employee', 'employee_category', 'opening_hours', 'salon_settings', 'schedule_override', 'service', 'session', 'user', 'user_permission', 'verification', 'work_hours'])
    expect(journalMode).toBe('wal')
  })

  it('enforces foreign keys', async () => {
    useTempDatabase()
    const { useDb } = await loadDb()
    const sqlite = useDb().$client
    expect(() => sqlite.prepare(`insert into session (id, expires_at, token, user_id, updated_at) values ('s', 0, 't', 'missing-user', 0)`).run())
      .toThrow(/FOREIGN KEY constraint failed/)
  })

  it('asks for db:reset when the database predates the regenerated migration', async () => {
    const path = useTempDatabase()
    const { useDb } = await loadDb()
    useDb().$client.close()
    // A database built from an older 0000_init.sql has the tables but a different migration hash.
    const sqlite = new Database(path)
    sqlite.prepare('delete from __drizzle_migrations').run()
    sqlite.close()

    vi.resetModules()
    const fresh = await loadDb()
    expect(() => fresh.useDb()).toThrow(`The database at ${path} was created from an older migration. Run \`pnpm db:reset\`.`)
  })

  it('does not cache a connection whose migration failed', async () => {
    useTempDatabase()
    const migrate = vi.fn()
      .mockImplementationOnce(() => {
        throw new Error('table `user` already exists')
      })
      .mockImplementationOnce(() => {})
    vi.doMock('drizzle-orm/better-sqlite3/migrator', () => ({ migrate }))
    const { useDb } = await loadDb()

    expect(() => useDb()).toThrow(/older migration/)
    const db = useDb()
    expect(migrate).toHaveBeenCalledTimes(2)
    expect(useDb()).toBe(db)
  })

  it.each([
    ['an unrelated error', new Error('disk I/O error')],
    ['a non-Error value', 'boom']
  ])('rethrows %s unchanged', async (_, failure) => {
    useTempDatabase()
    vi.doMock('drizzle-orm/better-sqlite3/migrator', () => ({
      migrate: () => {
        throw failure
      }
    }))
    const { useDb } = await loadDb()
    expect(() => useDb()).toThrow(failure)
  })
})
