// Far above the largest form the app sends, small enough to hold in memory before a route checks the session.
const maxBodyBytes = 64 * 1024

// h3 v1 has no body limit; v2 ships `bodyLimit`, which can replace this.
export default defineEventHandler(async (event) => {
  const { req } = event.node
  // Nitro's internal requests, e.g. for the HTML error page, repeat the client's headers but have no stream to read.
  if ('__unenv__' in req) {
    return
  }
  const declaredBytes = Number(req.headers['content-length'] ?? 0)
  if (!declaredBytes && !req.headers['transfer-encoding']) {
    return
  }

  const refuse = () => {
    // Without it Node keeps the connection and reads the rest of the refused body.
    setResponseHeader(event, 'Connection', 'close')
    return createError({ statusCode: 413, statusMessage: 'Content Too Large', message: `Request body must not exceed ${maxBodyBytes} bytes` })
  }

  if (declaredBytes > maxBodyBytes) {
    throw refuse()
  }

  // One buffer, because keeping every chunk would let a client multiply the memory with one-byte chunks.
  const body = Buffer.allocUnsafe(maxBodyBytes)
  let receivedBytes = 0
  try {
    // Leaving the loop would by default destroy the socket before the 413 is sent.
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      if (receivedBytes + chunk.length > maxBodyBytes) {
        throw refuse()
      }
      receivedBytes += chunk.copy(body, receivedBytes)
    }
  } catch (error) {
    // The client disconnected, which Nitro would otherwise log as a server error.
    if (req.destroyed) {
      throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Request body was interrupted' })
    }
    throw error
  }
  // The stream is spent, so `readBody` and `toWebRequest` take the body from here.
  Object.assign(req, { rawBody: body.subarray(0, receivedBytes) })
})
