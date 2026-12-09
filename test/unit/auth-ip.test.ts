import { describe, expect, it, vi } from 'vitest'
import { socketIpHeader, trustedIpHeaders } from '../../server/utils/auth-ip.ts'

describe('trustedIpHeaders', () => {
  it.each([undefined, '', '   '])('falls back to the internal socket IP header when TRUSTED_IP_HEADER is %j', (value) => {
    vi.stubEnv('TRUSTED_IP_HEADER', value)
    expect(trustedIpHeaders()).toEqual([socketIpHeader])
  })

  it('returns the trimmed lowercase header name when configured', () => {
    vi.stubEnv('TRUSTED_IP_HEADER', '  CF-Connecting-IP  ')
    expect(trustedIpHeaders()).toEqual(['cf-connecting-ip'])
  })

  it.each(['cf-connecting-ip,x-real-ip', 'x real ip'])('rejects %j because only one header name is supported', (value) => {
    vi.stubEnv('TRUSTED_IP_HEADER', value)
    expect(() => trustedIpHeaders()).toThrow('TRUSTED_IP_HEADER must be a single HTTP header name')
  })
})
