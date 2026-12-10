import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from '../../server/database/schema.ts'
import { loadRoute, stubNitroGlobals, type FakeEvent } from './support/nitro.ts'
import { useAuthEnv } from './support/env.ts'

const password = 'correct-horse-1'
let auth: typeof import('../../server/utils/auth.ts').auth
let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>
let categoryIds: Record<'Hair' | 'Beard', number>

beforeAll(async () => {
  useAuthEnv()
  stubNitroGlobals()
  vi.stubEnv('TRUSTED_IP_HEADER', undefined)
  ;({ auth } = await import('../../server/utils/auth.ts'))
  db = (await import('../../server/utils/db.ts')).useDb()
  vi.unstubAllEnvs()

  const insert = (name: string) => db.insert(schema.category).values({ name }).returning().get().id
  categoryIds = { Hair: insert('Hair'), Beard: insert('Beard') }
})

let counter = 0

async function staffHeaders(role: 'admin' | 'user', permissions: ('services' | 'bookings')[] = []) {
  const email = `${role}${++counter}@skeddy.test`
  const { user } = await auth.api.createUser({ body: { email, password, role, name: 'Anna', data: { last_name: 'Nowak' } } })
  if (permissions.length) {
    db.insert(schema.user_permission).values(permissions.map(permission => ({ user_id: user.id, permission }))).run()
  }
  const { headers } = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true })
  return new Headers({ cookie: headers.getSetCookie().map(value => value.split(';')[0]).join('; ') })
}

function input(overrides: Record<string, unknown> = {}) {
  return { name: 'Strzyżenie męskie', category_id: categoryIds.Hair, price: 80, duration_minutes: 45, active: true, ...overrides }
}

async function call<T = unknown>(route: string, event: FakeEvent) {
  return await (await loadRoute(route))(event) as T
}

interface Service { id: number, name: string, category_id: number, category: string, price: number, duration_minutes: number, active: boolean, archived_at: string | null }

async function create(headers: Headers, overrides: Record<string, unknown> = {}) {
  return await call<Service>('panel/services/index.post.ts', { headers, body: input(overrides) })
}

const routes: [string, Partial<FakeEvent>][] = [
  ['panel/services/index.get.ts', {}],
  ['panel/services/index.post.ts', { body: {} }],
  ['panel/services/[id].patch.ts', { body: {}, params: { id: '1' } }],
  ['panel/services/[id]/archive.post.ts', { params: { id: '1' } }],
  ['panel/services/[id]/restore.post.ts', { params: { id: '1' } }]
]

describe('panel services API access', () => {
  it.each(routes)('%s answers 401 without a session', async (route, extra) => {
    await expect(call(route, { headers: new Headers(), ...extra })).rejects.toMatchObject({ statusCode: 401 })
  })

  it.each(routes)('%s answers 403 for staff without the services permission', async (route, extra) => {
    await expect(call(route, { headers: await staffHeaders('user', ['bookings']), ...extra })).rejects.toMatchObject({ statusCode: 403 })
  })

  it('lets staff with the services permission manage services and pick categories', async () => {
    const headers = await staffHeaders('user', ['services'])
    const created = await create(headers)
    await expect(call('panel/services/index.get.ts', { headers })).resolves.toContainEqual(created)
    await expect(call('panel/categories.get.ts', { headers })).resolves.toEqual(expect.arrayContaining([{ id: categoryIds.Hair, name: 'Hair' }]))
  })
})

describe('POST /api/panel/services', () => {
  it('adds a service and answers 201 with it', async () => {
    const headers = await staffHeaders('admin')
    const event: FakeEvent = { headers, body: input({ name: '  Skin fade ', price: 90 }) }
    const created = await call<Service>('panel/services/index.post.ts', event)
    expect(event.status).toBe(201)
    expect(created).toEqual({ id: expect.any(Number), name: 'Skin fade', category_id: categoryIds.Hair, category: 'Hair', price: 90, duration_minutes: 45, active: true, archived_at: null })
  })

  it('answers 400 naming every invalid field', async () => {
    const headers = await staffHeaders('admin')
    await expect(call('panel/services/index.post.ts', { headers, body: { name: '', price: -5, active: true } })).rejects.toMatchObject({
      statusCode: 400,
      message: 'Invalid fields: name (required), category_id (required), price (invalid), duration_minutes (required)'
    })
  })

  it('answers 400 for a category that does not exist and stores nothing', async () => {
    const headers = await staffHeaders('admin')
    const before = db.select().from(schema.service).all().length
    await expect(create(headers, { category_id: 9999 })).rejects.toMatchObject({ statusCode: 400, data: { field: 'category_id' } })
    expect(db.select().from(schema.service).all()).toHaveLength(before)
  })
})

describe('PATCH /api/panel/services/:id', () => {
  it('changes the name, category and price', async () => {
    const headers = await staffHeaders('admin')
    const { id } = await create(headers)
    const updated = await call<Service>('panel/services/[id].patch.ts', {
      headers,
      params: { id: String(id) },
      body: input({ name: 'Trymowanie brody', category_id: categoryIds.Beard, price: 65, duration_minutes: 30 })
    })
    expect(updated).toEqual({ id, name: 'Trymowanie brody', category_id: categoryIds.Beard, category: 'Beard', price: 65, duration_minutes: 30, active: true, archived_at: null })
  })

  it.each(['999999', 'abc', '1.5'])('answers 404 for the id %j', async (id) => {
    const headers = await staffHeaders('admin')
    await expect(call('panel/services/[id].patch.ts', { headers, params: { id }, body: input() })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('answers 400 for an unknown category and leaves the service as it was', async () => {
    const headers = await staffHeaders('admin')
    const created = await create(headers)
    await expect(call('panel/services/[id].patch.ts', { headers, params: { id: String(created.id) }, body: input({ category_id: 9999, price: 1 }) }))
      .rejects.toMatchObject({ statusCode: 400 })
    await expect(call('panel/services/index.get.ts', { headers })).resolves.toContainEqual(created)
  })
})

describe('public services', () => {
  it('lists only active services, in the order they were added, without panel fields', async () => {
    const headers = await staffHeaders('admin')
    const first = await create(headers, { name: 'Public first' })
    const hidden = await create(headers, { name: 'Public hidden' })
    const last = await create(headers, { name: 'Public last', category_id: categoryIds.Beard })
    await call('panel/services/[id].patch.ts', { headers, params: { id: String(hidden.id) }, body: input({ name: 'Public hidden', active: false }) })

    const listed = (await call<{ name: string }[]>('services.get.ts', { headers: new Headers() })).filter(service => service.name.startsWith('Public'))
    expect(listed).toEqual([
      { id: first.id, name: 'Public first', category: 'Hair', price: 80, duration_minutes: 45 },
      { id: last.id, name: 'Public last', category: 'Beard', price: 80, duration_minutes: 45 }
    ])

    // The panel still lists the deactivated service, so it can be turned back on.
    await expect(call('panel/services/index.get.ts', { headers })).resolves.toContainEqual(expect.objectContaining({ id: hidden.id, active: false }))
  })
})

function archive(headers: Headers, id: number | string) {
  return call<Service>('panel/services/[id]/archive.post.ts', { headers, params: { id: String(id) } })
}

function restore(headers: Headers, id: number | string) {
  return call<Service>('panel/services/[id]/restore.post.ts', { headers, params: { id: String(id) } })
}

describe('archiving services', () => {
  it('archives an active service, which leaves the offer as inactive', async () => {
    const headers = await staffHeaders('user', ['services'])
    const { id } = await create(headers, { name: 'Archived offer' })
    const before = Date.now()
    const archived = await archive(headers, id)
    expect(archived).toMatchObject({ id, active: false })
    expect(Date.parse(archived.archived_at!)).toBeGreaterThanOrEqual(before - 1000)

    const offer = await call<{ id: number }[]>('services.get.ts', { headers: new Headers() })
    expect(offer.map(service => service.id)).not.toContain(id)
    await expect(call('panel/services/index.get.ts', { headers })).resolves.toContainEqual(archived)
  })

  it('refuses to edit or archive an archived service', async () => {
    const headers = await staffHeaders('admin')
    const { id } = await create(headers)
    await archive(headers, id)
    await expect(call('panel/services/[id].patch.ts', { headers, params: { id: String(id) }, body: input({ active: true }) }))
      .rejects.toMatchObject({ statusCode: 409, message: 'Restore the service before editing it' })
    await expect(archive(headers, id)).rejects.toMatchObject({ statusCode: 409, message: 'The service is already archived' })
  })

  it('restores a service to the list as inactive, so it can be turned on again', async () => {
    const headers = await staffHeaders('admin')
    const { id } = await create(headers)
    await archive(headers, id)
    await expect(restore(headers, id)).resolves.toMatchObject({ id, active: false, archived_at: null })
    await expect(restore(headers, id)).rejects.toMatchObject({ statusCode: 409, message: 'The service is not archived' })

    const turnedOn = await call<Service>('panel/services/[id].patch.ts', { headers, params: { id: String(id) }, body: input({ active: true }) })
    expect(turnedOn.active).toBe(true)
  })

  it.each(['999999', 'abc', '', '99999999999999999'])('answers 404 for the id %j', async (id) => {
    const headers = await staffHeaders('admin')
    await expect(archive(headers, id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(restore(headers, id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('reads only plain decimal ids, so another spelling of an existing id is unknown', async () => {
    const headers = await staffHeaders('admin')
    const { id } = await create(headers)
    for (const spelling of [`0x${id.toString(16)}`, `${id}e0`, ` ${id}`, `0${id}`, `${id}.0`]) {
      await expect(archive(headers, spelling)).rejects.toMatchObject({ statusCode: 404 })
      await expect(call('panel/services/[id].patch.ts', { headers, params: { id: spelling }, body: input() })).rejects.toMatchObject({ statusCode: 404 })
    }
    await expect(call('panel/services/index.get.ts', { headers })).resolves.toContainEqual(expect.objectContaining({ id, archived_at: null }))
  })
})
