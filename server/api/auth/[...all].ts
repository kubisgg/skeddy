import { socketIpHeader } from '../../utils/auth-ip.ts'

export default defineEventHandler((event) => {
  const request = toWebRequest(event)
  // Always overwrite or strip the internal header so a client cannot spoof the socket address.
  const peerIp = getRequestIP(event)
  if (peerIp) {
    request.headers.set(socketIpHeader, peerIp)
  } else {
    request.headers.delete(socketIpHeader)
  }
  return auth.handler(request)
})
