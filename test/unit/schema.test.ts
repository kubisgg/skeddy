import { eq } from 'drizzle-orm'
import { getTableConfig } from 'drizzle-orm/sqlite-core'
import { beforeAll, describe, expect, it } from 'vitest'
import * as schema from '../../server/database/schema.ts'
import { useTempDatabase } from './support/env.ts'

let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>

beforeAll(async () => {
  useTempDatabase()
  db = (await import('../../server/utils/db.ts')).useDb()
})

describe('schema', () => {
  it.each([
    [schema.session, 'session_user_id_idx'],
    [schema.account, 'account_user_id_idx']
  ])('ties %#: rows to users with a cascading foreign key and an index', (table, indexName) => {
    const config = getTableConfig(table)
    const [foreignKey] = config.foreignKeys
    expect(config.foreignKeys).toHaveLength(1)
    expect(foreignKey!.onDelete).toBe('cascade')
    expect(getTableConfig(foreignKey!.reference().foreignTable).name).toBe('user')
    expect(config.indexes.map(index => index.config.name)).toEqual([indexName])
  })

  it('indexes verification identifiers', () => {
    expect(getTableConfig(schema.verification).indexes.map(index => index.config.name)).toEqual(['verification_identifier_idx'])
  })

  it('deletes sessions and accounts together with their user', () => {
    const at = new Date(0)
    db.insert(schema.user).values({ id: 'u1', name: 'Anna', last_name: 'Nowak', email: 'anna@skeddy.test' }).run()
    db.insert(schema.session).values({ id: 's1', token: 't1', userId: 'u1', expiresAt: at, updatedAt: at }).run()
    db.insert(schema.account).values({ id: 'a1', accountId: 'u1', providerId: 'credential', userId: 'u1', updatedAt: at }).run()

    db.delete(schema.user).where(eq(schema.user.id, 'u1')).run()
    expect(db.select().from(schema.session).all()).toEqual([])
    expect(db.select().from(schema.account).all()).toEqual([])
  })

  it.each([
    ['user', schema.user, { id: 'u2', name: 'Ewa', last_name: 'Kowalska', email: 'ewa@skeddy.test' }, { name: 'Ola' }],
    ['session', schema.session, { id: 's2', token: 't2', userId: 'u2', expiresAt: new Date(0), updatedAt: new Date(0) }, { token: 't3' }],
    ['account', schema.account, { id: 'a2', accountId: 'u2', providerId: 'credential', userId: 'u2', updatedAt: new Date(0) }, { scope: 'x' }],
    ['verification', schema.verification, { id: 'v1', identifier: 'reset', value: 'code', expiresAt: new Date(0), updatedAt: new Date(0) }, { value: 'new' }]
  ] as const)('sets updatedAt when a %s row changes', (_, table, row, change) => {
    db.insert(table).values(row as never).run()
    const before = Date.now()
    db.update(table).set(change as never).where(eq(table.id, row.id)).run()
    const [{ updatedAt }] = db.select({ updatedAt: table.updatedAt }).from(table).where(eq(table.id, row.id)).all() as [{ updatedAt: Date }]
    expect(updatedAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
  })
})
