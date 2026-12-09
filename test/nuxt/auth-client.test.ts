import { beforeEach, describe, expect, it, vi } from 'vitest'

const { clientSignOut, clientOptions } = vi.hoisted(() => ({ clientSignOut: vi.fn(), clientOptions: [] as { plugins: { id: string }[] }[] }))

vi.mock('better-auth/vue', () => ({
  createAuthClient: (options: { plugins: { id: string }[] }) => {
    clientOptions.push(options)
    return { signOut: clientSignOut }
  }
}))

const { authClient, signOut } = await import('~/utils/auth-client')

beforeEach(() => {
  clientSignOut.mockReset()
})

describe('authClient', () => {
  it('registers the admin plugin and the additional user fields', () => {
    expect(authClient).toBeDefined()
    expect(clientOptions.at(-1)?.plugins.map(plugin => plugin.id)).toEqual(['admin-client', 'additional-fields-client'])
  })
})

describe('signOut', () => {
  it('resolves when the server signs the user out', async () => {
    clientSignOut.mockResolvedValue({ data: { success: true }, error: null })
    await expect(signOut()).resolves.toBeUndefined()
  })

  it('throws the server message for an HTTP error', async () => {
    clientSignOut.mockResolvedValue({ data: null, error: { status: 403, message: 'Invalid origin' } })
    await expect(signOut()).rejects.toThrow('Invalid origin')
  })

  it('throws the status when the error has no message', async () => {
    clientSignOut.mockResolvedValue({ data: null, error: { status: 500 } })
    await expect(signOut()).rejects.toThrow('Sign-out failed with status 500')
  })

  it('lets network failures through', async () => {
    clientSignOut.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(signOut()).rejects.toThrow('Failed to fetch')
  })
})
