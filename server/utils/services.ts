import { asc, eq } from 'drizzle-orm'
import { category, service } from '../database/schema.ts'
import { parseServiceInput, type ServiceInput } from '../../shared/utils/service-rules.ts'
import { useDb } from './db.ts'

type Db = ReturnType<typeof useDb>
type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0]

const columns = {
  id: service.id,
  name: service.name,
  category_id: service.category_id,
  category: category.name,
  price: service.price,
  duration_minutes: service.duration_minutes,
  active: service.active,
  archived_at: service.archived_at
}

// Services keep the order the owner added them in, which is how the salon lists its offer.
function selectServices(db: Db | Transaction = useDb()) {
  return db.select(columns).from(service).innerJoin(category, eq(category.id, service.category_id)).orderBy(asc(service.id)).$dynamic()
}

/** Active services for the public salon page. */
export function listPublicServices() {
  return selectServices().where(eq(service.active, true)).all()
    .map(({ id, name, category, price, duration_minutes }) => ({ id, name, category, price, duration_minutes }))
}

export type PublicService = ReturnType<typeof listPublicServices>[number]

// Sent as an ISO string, which is what the panel receives as JSON anyway.
function toPanelService(row: ReturnType<ReturnType<typeof selectServices>['all']>[number]) {
  return { ...row, archived_at: row.archived_at?.toISOString() ?? null }
}

/** Every service, inactive and archived ones included, for the panel, which shows the archive on its own tab. */
export function listPanelServices() {
  return selectServices().all().map(toPanelService)
}

export type PanelService = ReturnType<typeof listPanelServices>[number]

/** Validates a request body with the rules the form uses, or throws 400 naming every invalid field. */
export function readServiceInput(body: unknown) {
  const result = parseServiceInput(body)
  if (result.issues) {
    const fields = result.issues.map(issue => `${issue.field} (${issue.code})`).join(', ')
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: `Invalid fields: ${fields}`, data: { issues: result.issues } })
  }
  return result.data
}

function notFound() {
  return createError({ statusCode: 404, statusMessage: 'Not Found', message: 'No such service' })
}

// Checked inside the write transaction, which better-sqlite3 runs synchronously.
function assertCategoryExists(tx: Transaction, id: number) {
  if (!tx.select({ id: category.id }).from(category).where(eq(category.id, id)).get()) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Unknown category', data: { field: 'category_id' } })
  }
}

function findService(tx: Transaction, id: number) {
  return toPanelService(selectServices(tx).where(eq(service.id, id)).get()!)
}

/** A service id from a route or query string, or undefined when it is not one. */
export function parseServiceId(raw: unknown) {
  // Only plain decimal ids: Number() would also read "0x7" or "7e0" as service 7.
  const id = typeof raw === 'string' && /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : Number.NaN
  return Number.isSafeInteger(id) ? id : undefined
}

/** The stored service behind the raw route parameter `id`; anything but a known service id gives 404. */
function requireService(tx: Transaction, id: string) {
  const serviceId = parseServiceId(id)
  const found = serviceId !== undefined
    ? tx.select({ id: service.id, archived_at: service.archived_at }).from(service).where(eq(service.id, serviceId)).get()
    : undefined
  if (!found) {
    throw notFound()
  }
  return found
}

function conflict(message: string) {
  return createError({ statusCode: 409, statusMessage: 'Conflict', message })
}

export function createService(input: ServiceInput) {
  return useDb().transaction((tx) => {
    assertCategoryExists(tx, input.category_id)
    const { id } = tx.insert(service).values(input).returning({ id: service.id }).get()
    return findService(tx, id)
  })
}

/** Archived services are read-only until restored, so one cannot be switched back on while it sits in the archive. */
export function updateService(id: string, input: ServiceInput) {
  return useDb().transaction((tx) => {
    const current = requireService(tx, id)
    if (current.archived_at) {
      throw conflict('Restore the service before editing it')
    }
    assertCategoryExists(tx, input.category_id)
    tx.update(service).set(input).where(eq(service.id, current.id)).run()
    return findService(tx, current.id)
  })
}

/** Takes the service off the offer and off the panel list; it stays stored for the bookings that point at it. */
export function archiveService(id: string) {
  return useDb().transaction((tx) => {
    const current = requireService(tx, id)
    if (current.archived_at) {
      throw conflict('The service is already archived')
    }
    tx.update(service).set({ active: false, archived_at: new Date() }).where(eq(service.id, current.id)).run()
    return findService(tx, current.id)
  })
}

/** Brings the service back to the panel list as inactive, so it reaches the offer only once someone turns it on. */
export function restoreService(id: string) {
  return useDb().transaction((tx) => {
    const current = requireService(tx, id)
    if (!current.archived_at) {
      throw conflict('The service is not archived')
    }
    tx.update(service).set({ archived_at: null }).where(eq(service.id, current.id)).run()
    return findService(tx, current.id)
  })
}
