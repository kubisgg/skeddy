import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import * as schema from '../database/schema.ts'

let db: ReturnType<typeof drizzle<typeof schema>> | undefined

export function databasePath() {
  return resolve(process.env.DATABASE_PATH || './data/skeddy.sqlite')
}

/** Opens the SQLite database once per process and applies pending migrations. */
export function useDb() {
  if (!db) {
    const path = databasePath()
    mkdirSync(dirname(path), { recursive: true })

    const sqlite = new Database(path)
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('foreign_keys = ON')

    const instance = drizzle(sqlite, { schema })
    try {
      migrate(instance, { migrationsFolder: resolve('server/database/migrations') })
    } catch (error) {
      // Cache nothing on failure, so the next call retries instead of reusing an unmigrated connection.
      sqlite.close()
      // Before the first deploy the init migration is regenerated, so an older local database replays it and collides.
      if (error instanceof Error && /already exists/.test(String(error.cause ?? error.message))) {
        throw new Error(`The database at ${path} was created from an older migration. Run \`pnpm db:reset\`.`, { cause: error })
      }
      throw error
    }
    db = instance
  }

  return db
}
