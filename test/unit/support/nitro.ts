import { vi } from 'vitest'

export interface FakeEvent {
  headers: Headers
  method?: string
  path?: string
  body?: unknown
  params?: Record<string, string>
  query?: Record<string, string>
  status?: number
}

/** Stand-ins for the h3 helpers Nitro auto-imports, enough for handlers that read headers, a JSON body, route params and the query. */
export function stubNitroGlobals() {
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
  vi.stubGlobal('createError', (input: { statusCode: number, statusMessage: string, message: string, data?: unknown }) =>
    Object.assign(new Error(input.message), { statusCode: input.statusCode, statusMessage: input.statusMessage, data: input.data }))
  vi.stubGlobal('readBody', async (event: FakeEvent) => event.body)
  vi.stubGlobal('getRouterParam', (event: FakeEvent, name: string) => event.params?.[name])
  vi.stubGlobal('getQuery', (event: FakeEvent) => event.query ?? {})
  vi.stubGlobal('getRequestHeader', (event: FakeEvent, name: string) => event.headers.get(name) ?? undefined)
  vi.stubGlobal('getRequestHost', (event: FakeEvent) => event.headers.get('host') ?? '')
  vi.stubGlobal('setResponseStatus', (event: FakeEvent, status: number) => {
    event.status = status
  })
}

type Handler = (event: FakeEvent) => Promise<unknown>

/**
 * Imports a file under server/ that uses Nitro globals. The path is built at runtime so the node
 * typecheck, which has no Nitro globals, does not pull the file in.
 */
export async function importServer<T>(path: string) {
  return await import(/* @vite-ignore */ `../../../server/${path}`) as T
}

/** Loads a handler module under server/, e.g. `middleware/panel-same-origin.ts`. */
export async function loadHandler(path: string) {
  return (await importServer<{ default: Handler }>(path)).default
}

/** Loads a route under server/api, e.g. `panel/me.get.ts`. */
export async function loadRoute(route: string) {
  return await loadHandler(`api/${route}`)
}
