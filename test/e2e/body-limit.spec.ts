import { once } from 'node:events'
import { request } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { expect, test } from './fixtures.ts'
import { port } from './server.ts'

const limit = 64 * 1024

// Playwright's own client always sends Content-Length, so chunked requests need node:http.
async function post(path: string, body: string, headers: Record<string, string | number>) {
  const req = request({ host: '127.0.0.1', port, path, method: 'POST', headers: { 'content-type': 'application/json', ...headers } })
  // The server closes the connection after a 413, which can fail the rest of the upload.
  req.on('error', () => {})
  req.end(body)
  const [res] = await once(req, 'response') as [IncomingMessage]
  res.resume()
  return res.statusCode
}

for (const path of ['/api/bookings', '/api/auth/sign-in/email', '/api/panel/password']) {
  test(`${path} refuses a body over the limit, declared or chunked`, async ({ extraHTTPHeaders }) => {
    const body = JSON.stringify({ email: 'a'.repeat(limit) })
    expect(await post(path, body, { ...extraHTTPHeaders, 'content-length': body.length })).toBe(413)
    expect(await post(path, body, { ...extraHTTPHeaders, 'transfer-encoding': 'chunked' })).toBe(413)
  })
}

test('a chunked body within the limit still reaches the auth route', async ({ extraHTTPHeaders }) => {
  const body = JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password' })
  expect(await post('/api/auth/sign-in/email', body, { ...extraHTTPHeaders, 'transfer-encoding': 'chunked' })).toBe(401)
})

// Nuxt renders HTML errors through an internal request that repeats the original headers.
for (const [name, headers] of [
  ['declared', (bytes: number) => ({ 'content-length': bytes })],
  ['chunked', () => ({ 'transfer-encoding': 'chunked' })]
] as const) {
  test(`the HTML error page keeps the status of a ${name} request`, async ({ extraHTTPHeaders }) => {
    const large = 'a'.repeat(limit + 1)
    expect(await post('/api/bookings', large, { ...extraHTTPHeaders, ...headers(large.length), accept: 'text/html' })).toBe(413)
    expect(await post('/api/missing', '{}', { ...extraHTTPHeaders, ...headers(2), accept: 'text/html' })).toBe(404)
  })
}
