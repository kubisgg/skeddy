import { once } from 'node:events'
import { createServer, request } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { importServer, stubNitroGlobals } from './support/nitro.ts'

interface NodeEvent {
  node: { req: IncomingMessage & { rawBody?: Buffer }, res: ServerResponse }
}

const limit = 64 * 1024
let server: Server
let limitBody: (event: { node: { req: object, res?: ServerResponse } }) => Promise<void>

beforeAll(async () => {
  stubNitroGlobals()
  vi.stubGlobal('setResponseHeader', (event: NodeEvent, name: string, value: string) => event.node.res.setHeader(name, value))
  limitBody = (await importServer<{ default: typeof limitBody }>('middleware/body-limit.ts')).default

  // Answers with the number of bytes the middleware handed over, or "none" when it left the request alone.
  server = createServer(async (req: NodeEvent['node']['req'], res) => {
    try {
      await limitBody({ node: { req, res } })
      res.end(String(req.rawBody?.length ?? 'none'))
    } catch (error) {
      res.statusCode = (error as { statusCode?: number }).statusCode ?? 500
      res.end()
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
})

afterAll(() => {
  server.close()
})

async function send(method: string, bytes: number, headers: Record<string, string | number>) {
  const req = request({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, method, headers })
  // The server closes the connection after a 413, which can fail the rest of the upload.
  req.on('error', () => {})
  req.end(Buffer.alloc(bytes, 'a'))
  const [res] = await once(req, 'response') as [IncomingMessage]
  let text = ''
  for await (const chunk of res) {
    text += chunk
  }
  return { status: res.statusCode, text, connection: res.headers.connection }
}

describe('body limit', () => {
  const framings: [string, (bytes: number) => Record<string, string | number>][] = [
    ['Content-Length', bytes => ({ 'content-length': bytes })],
    ['chunked encoding', () => ({ 'transfer-encoding': 'chunked' })]
  ]

  it.each(framings)('hands over a body of exactly the limit sent with %s', async (_, headers) => {
    await expect(send('POST', limit, headers(limit))).resolves.toMatchObject({ status: 200, text: String(limit) })
  })

  it.each(framings)('refuses one byte more sent with %s and closes the connection', async (_, headers) => {
    await expect(send('POST', limit + 1, headers(limit + 1))).resolves.toMatchObject({ status: 413, connection: 'close' })
  })

  it('leaves a request without a body alone', async () => {
    await expect(send('GET', 0, {})).resolves.toMatchObject({ status: 200, text: 'none' })
  })

  it('leaves Nitro\'s internal requests alone, which repeat the client\'s headers without a stream', async () => {
    const req = { __unenv__: {}, headers: { 'content-length': String(limit + 1) } }
    await expect(limitBody({ node: { req } })).resolves.toBeUndefined()
  })

  it('does not keep an object for every chunk, so tiny chunks cost no extra memory', async () => {
    setFlagsFromString('--expose-gc')
    const collectGarbage = runInNewContext('gc') as () => void
    const heapUsed = () => {
      collectGarbage()
      return process.memoryUsage().heapUsed
    }
    let growth = 0
    async function* oneByteChunks() {
      const before = heapUsed()
      for (let sent = 0; sent < limit; sent++) {
        yield Buffer.from('a')
      }
      // Lets Node release what the stream itself queued, so only what the middleware keeps is measured.
      await setImmediate()
      growth = heapUsed() - before
    }
    const req = Object.assign(Readable.from(oneByteChunks()), { headers: { 'transfer-encoding': 'chunked' }, rawBody: undefined as Buffer | undefined })

    await limitBody({ node: { req } })
    expect(req.rawBody?.toString()).toBe('a'.repeat(limit))
    expect(growth).toBeLessThan(1024 * 1024)
  })

  it('reports a client that disconnects mid-body as a bad request, not a server error', async () => {
    async function* interrupted() {
      yield Buffer.from('a')
      throw Object.assign(new Error('aborted'), { code: 'ECONNRESET' })
    }
    const req = Object.assign(Readable.from(interrupted()), { headers: { 'transfer-encoding': 'chunked' } })
    await expect(limitBody({ node: { req } })).rejects.toMatchObject({ statusCode: 400 })
  })
})
