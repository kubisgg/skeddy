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

  it.each([
    [schema.employee, ['user']],
    [schema.employee_category, ['employee', 'category']],
    [schema.work_hours, ['employee']],
    [schema.schedule_override, ['employee']],
    [schema.user_permission, ['user']]
  ])('removes %#: rows of employee data together with what they point to', (table, targets) => {
    const foreignKeys = getTableConfig(table).foreignKeys
    expect(foreignKeys.map(foreignKey => getTableConfig(foreignKey.reference().foreignTable).name)).toEqual(targets)
    expect(foreignKeys.every(foreignKey => foreignKey.onDelete === 'cascade')).toBe(true)
  })

  it('deletes the employee profile, its schedule, categories and permissions together with the user', () => {
    db.insert(schema.user).values({ id: 'e1', name: 'Ola', last_name: 'Nowak', email: 'ola@skeddy.test' }).run()
    db.insert(schema.employee).values({ user_id: 'e1', job_title: 'Barber' }).run()
    const { id: categoryId } = db.insert(schema.category).values({ name: 'Hair' }).returning().get()
    db.insert(schema.employee_category).values({ employee_id: 'e1', category_id: categoryId }).run()
    db.insert(schema.work_hours).values({ employee_id: 'e1', weekday: 0, start_time: '10:00', end_time: '18:00' }).run()
    db.insert(schema.schedule_override).values({ employee_id: 'e1', date: '2030-01-01', start_time: null, end_time: null }).run()
    db.insert(schema.user_permission).values({ user_id: 'e1', permission: 'services' }).run()

    db.delete(schema.user).where(eq(schema.user.id, 'e1')).run()
    for (const table of [schema.employee, schema.employee_category, schema.work_hours, schema.schedule_override, schema.user_permission]) {
      expect(db.select().from(table).all()).toEqual([])
    }
  })

  it('keeps a category while a service uses it, and rejects a negative price, an empty duration or an active archived service', () => {
    const { id: categoryId } = db.insert(schema.category).values({ name: 'Service category' }).returning().get()
    const service = { name: 'Strzyżenie', category_id: categoryId, price: 80, duration_minutes: 45 }
    db.insert(schema.service).values(service).run()

    expect(() => db.delete(schema.category).where(eq(schema.category.id, categoryId)).run()).toThrow(/FOREIGN KEY/)
    expect(() => db.insert(schema.service).values({ ...service, price: -1 }).run()).toThrow(/service_price_check/)
    expect(() => db.insert(schema.service).values({ ...service, duration_minutes: 0 }).run()).toThrow(/service_duration_check/)
    expect(() => db.insert(schema.service).values({ ...service, archived_at: new Date() }).run()).toThrow(/service_archived_check/)
    expect(() => db.insert(schema.service).values({ ...service, active: false, archived_at: new Date() }).run()).not.toThrow()
    const config = getTableConfig(schema.service)
    expect(config.foreignKeys.map(foreignKey => getTableConfig(foreignKey.reference().foreignTable).name)).toEqual(['category'])
    expect(config.indexes.map(index => index.config.name)).toEqual(['service_category_id_idx'])
  })

  it('keeps an employee and a service while a booking uses them, and rejects an empty visit or a negative price', () => {
    db.insert(schema.user).values({ id: 'booked', name: 'Ola', last_name: 'Nowak', email: 'booked@skeddy.test' }).run()
    db.insert(schema.employee).values({ user_id: 'booked', job_title: 'Barber' }).run()
    const { id: categoryId } = db.insert(schema.category).values({ name: 'Booked category' }).returning().get()
    const { id: serviceId } = db.insert(schema.service).values({ name: 'Strzyżenie', category_id: categoryId, price: 80, duration_minutes: 45 }).returning().get()
    const booking = { employee_id: 'booked', service_id: serviceId, date: '2030-01-07', start_time: '10:00', end_time: '10:45', price: 80, client_name: 'Anna', client_last_name: 'Nowak', client_phone: '+48600700800', client_email: 'anna@example.com', attempt_id: 'a' }
    db.insert(schema.booking).values(booking).run()

    expect(() => db.delete(schema.user).where(eq(schema.user.id, 'booked')).run()).toThrow(/FOREIGN KEY/)
    expect(() => db.delete(schema.service).where(eq(schema.service.id, serviceId)).run()).toThrow(/FOREIGN KEY/)
    expect(() => db.insert(schema.booking).values({ ...booking, end_time: '10:00' }).run()).toThrow(/booking_time_check/)
    expect(() => db.insert(schema.booking).values({ ...booking, price: -1 }).run()).toThrow(/booking_price_check/)
    const config = getTableConfig(schema.booking)
    expect(config.foreignKeys.map(foreignKey => getTableConfig(foreignKey.reference().foreignTable).name)).toEqual(['employee', 'service'])
    expect(config.indexes.map(index => index.config.name)).toEqual(['booking_employee_id_date_idx', 'booking_service_id_idx'])
  })

  it('holds one row of salon settings and rejects a negative break', () => {
    expect(() => db.insert(schema.salon_settings).values({ id: 2, visit_break_minutes: 10 }).run()).toThrow(/salon_settings_id_check/)
    expect(() => db.insert(schema.salon_settings).values({ id: 1, visit_break_minutes: -5 }).run()).toThrow(/salon_settings_visit_break_check/)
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

  // Every row starts at epoch 0, so only $onUpdate can move updatedAt forward.
  const epoch = new Date(0)
  it.each([
    ['user', schema.user, { name: 'Ola' }, () => ({})],
    ['session', schema.session, { token: 'changed' }, (id: string) => ({ token: `t-${id}`, userId: id, expiresAt: epoch })],
    ['account', schema.account, { scope: 'x' }, (id: string) => ({ accountId: id, providerId: 'credential', userId: id })],
    ['verification', schema.verification, { value: 'new' }, () => ({ identifier: 'reset', value: 'code', expiresAt: epoch })]
  ] as const)('sets updatedAt when a %s row changes', (name, table, change, columns) => {
    const id = `${name}-updated`
    db.insert(schema.user).values({ id, name: 'Ewa', last_name: 'Kowalska', email: `${id}@skeddy.test`, updatedAt: epoch }).onConflictDoNothing().run()
    if (table !== schema.user) {
      db.insert(table).values({ id, updatedAt: epoch, ...columns(id) } as never).run()
    }
    const before = Date.now()
    db.update(table).set(change as never).where(eq(table.id, id)).run()
    const [{ updatedAt }] = db.select({ updatedAt: table.updatedAt }).from(table).where(eq(table.id, id)).all() as [{ updatedAt: Date }]
    expect(updatedAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
  })
})
