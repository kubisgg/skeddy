/** Internal header overwritten by the auth route with the TCP peer IP so clients cannot spoof it. */
export const socketIpHeader = 'x-skeddy-socket-ip'

/** Returns the single proxy header named in TRUSTED_IP_HEADER, or the server-set socket IP header by default. */
export function trustedIpHeaders() {
  const header = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase()
  if (!header) {
    return [socketIpHeader]
  }
  if (!/^[a-z0-9-]+$/.test(header)) {
    throw new Error('TRUSTED_IP_HEADER must be a single HTTP header name (for example cf-connecting-ip or x-real-ip).')
  }
  return [header]
}
