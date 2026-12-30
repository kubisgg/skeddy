import { beforeAll, describe, expect, it, vi } from 'vitest'
import { socketIpHeader } from '../../server/utils/auth-ip.ts'
import { testOrigin, useAuthEnv } from './support/env.ts'

const password = 'correct-horse-1'
let auth: typeof import('../../server/utils/auth.ts').auth
let db: ReturnType<typeof import('../../server/utils/db.ts').useDb>

beforeAll(async () => {
  useAuthEnv()
  // Better Auth skips its origin check under NODE_ENV=test or TEST, and reads NODE_ENV once on import.
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('TEST', '')
  vi.stubEnv('TRUSTED_IP_HEADER', undefined)
  ;({ auth } = await import('../../server/utils/auth.ts'))
  db = (await import('../../server/utils/db.ts')).useDb()
  vi.unstubAllEnvs()
})

let counter = 0
function uniqueEmail(prefix = 'user') {
  return `${prefix}${++counter}@skeddy.test`
}

async function createUser(role: 'admin' | 'user' | 'user,admin', email = uniqueEmail(role.replace(',', '-'))) {
  // The endpoint types roles as admin or user, but Better Auth stores several roles comma-separated.
  const { user } = await auth.api.createUser({ body: { email, password, role: role as 'admin', name: 'Anna', data: { last_name: 'Nowak' } } })
  return user
}

function storedNames(email: string) {
  return db.$client.prepare('select name, last_name from user where email = ?').get(email)
}

async function signIn(email: string, pass = password) {
  const { headers } = await auth.api.signInEmail({ body: { email, password: pass }, returnHeaders: true })
  const cookie = headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  return new Headers({ cookie })
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return auth.handler(new Request(`${testOrigin}/api/auth${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'origin': testOrigin, ...headers },
    body: JSON.stringify(body)
  }))
}

const tooLongEmail = `${'x'.repeat(254)}@skeddy.test`

describe('accounts created by the admin plugin', () => {
  it('stores the first name, last name and role', async () => {
    const user = await createUser('admin')
    expect(user).toMatchObject({ name: 'Anna', last_name: 'Nowak', role: 'admin' })
  })

  it('can sign in with the password', async () => {
    const user = await createUser('user')
    const headers = await signIn(user.email)
    const session = await auth.api.getSession({ headers })
    expect(session?.user).toMatchObject({ email: user.email, role: 'user', last_name: 'Nowak' })
  })

  it('rejects a too long email', async () => {
    await expect(createUser('user', tooLongEmail)).rejects.toMatchObject({ statusCode: 400, body: { message: 'Enter a valid email address.' } })
    expect(storedNames(tooLongEmail)).toBeUndefined()
  })

  it.each([
    ['no email', { email: undefined }, 'Enter a valid email address.'],
    ['a short password', { password: 'short' }, 'Password must have at least 8 characters.'],
    ['a too long password', { password: 'a'.repeat(129) }, 'Password must have at most 128 characters.'],
    ['no password', { password: undefined }, 'Password must have at least 8 characters.'],
    ['no last name', { data: {} }, 'last_name must be a non-empty string.'],
    ['no data at all', { data: undefined }, 'last_name must be a non-empty string.'],
    ['a blank last name', { data: { last_name: '   ' } }, 'last_name must be a non-empty string.'],
    ['a numeric last name', { data: { last_name: 7 } }, 'last_name must be a non-empty string.']
  ])('rejects %s', async (_, override, message) => {
    const email = uniqueEmail('rejected')
    const body = { email, password, role: 'user' as const, name: 'Anna', data: { last_name: 'Nowak' } as Record<string, unknown>, ...override }
    await expect(auth.api.createUser({ body: body as never })).rejects.toMatchObject({ statusCode: 400, body: { message } })
    expect(db.$client.prepare('select count(*) from user where email = ?').pluck().get(email)).toBe(0)
  })
})

describe('public endpoints', () => {
  it('has sign-up disabled', async () => {
    const email = uniqueEmail('signup')
    const response = await post('/sign-up/email', { email, password, name: 'Eve', last_name: 'X' })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'EMAIL_PASSWORD_SIGN_UP_DISABLED' })
    expect(storedNames(email)).toBeUndefined()
  })

  it('answers a wrong password with 401', async () => {
    const user = await createUser('admin')
    const response = await post('/sign-in/email', { email: user.email, password: 'wrong-password' })
    expect(response.status).toBe(401)
  })

  it('signs in from the app origin', async () => {
    const user = await createUser('admin')
    const response = await post('/sign-in/email', { email: user.email, password })
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toMatch(/better-auth\.session_token=/)
  })

  it('rejects sign-in from a foreign origin', async () => {
    const user = await createUser('admin')
    const response = await post('/sign-in/email', { email: user.email, password }, { origin: 'https://evil.example' })
    expect(response.status).toBe(403)
  })

  it('reads the client IP from the internal socket header by default', () => {
    expect(auth.options.advanced?.ipAddress?.ipAddressHeaders).toEqual([socketIpHeader])
  })
})

describe('self-service profile updates', () => {
  it('forbid changing the own name', async () => {
    const user = await createUser('user')
    const headers = await signIn(user.email)
    await expect(auth.api.updateUser({ body: { name: 'Mallory' }, headers }))
      .rejects.toMatchObject({ statusCode: 403, body: { message: 'Only an admin can change the name' } })
    expect(storedNames(user.email)).toEqual({ name: 'Anna', last_name: 'Nowak' })
  })

  it('do not accept last_name from the user', async () => {
    const user = await createUser('user')
    const headers = await signIn(user.email)
    await expect(auth.api.updateUser({ body: { last_name: 'Mallory' } as never, headers })).rejects.toMatchObject({ statusCode: 400 })
    expect(storedNames(user.email)).toEqual({ name: 'Anna', last_name: 'Nowak' })
  })

  it('still allow other fields', async () => {
    const user = await createUser('user')
    const headers = await signIn(user.email)
    await auth.api.updateUser({ body: { image: 'https://example.com/a.png' }, headers })
    const session = await auth.api.getSession({ headers })
    expect(session?.user).toMatchObject({ image: 'https://example.com/a.png', name: 'Anna' })
  })
})

describe('admin updates', () => {
  async function adminHeaders() {
    const admin = await createUser('admin')
    return await signIn(admin.email)
  }

  it('change the name and last name', async () => {
    const headers = await adminHeaders()
    const target = await createUser('user')
    const updated = await auth.api.adminUpdateUser({ body: { userId: target.id, data: { name: 'Ewa', last_name: 'Kowalska' } }, headers })
    expect(updated).toMatchObject({ name: 'Ewa', last_name: 'Kowalska' })
  })

  it('skip the last name check when it is not part of the update', async () => {
    const headers = await adminHeaders()
    const target = await createUser('user')
    const updated = await auth.api.adminUpdateUser({ body: { userId: target.id, data: { name: 'Ewa' } }, headers })
    expect(updated).toMatchObject({ name: 'Ewa', last_name: 'Nowak' })
  })

  it.each<[string | null]>([[''], ['  '], [null]])('reject the last name %j', async (lastName) => {
    const headers = await adminHeaders()
    const target = await createUser('user')
    await expect(auth.api.adminUpdateUser({ body: { userId: target.id, data: { last_name: lastName } }, headers }))
      .rejects.toMatchObject({ statusCode: 400, body: { message: 'last_name must be a non-empty string.' } })
    expect(storedNames(target.email)).toEqual({ name: 'Anna', last_name: 'Nowak' })
  })

  it('reject a too long email', async () => {
    const headers = await adminHeaders()
    const target = await createUser('user')
    await expect(auth.api.adminUpdateUser({ body: { userId: target.id, data: { email: tooLongEmail } }, headers }))
      .rejects.toMatchObject({ statusCode: 400, body: { message: 'Enter a valid email address.' } })
    expect(storedNames(target.email)).toEqual({ name: 'Anna', last_name: 'Nowak' })
  })

  it('are refused for an account with only the user role', async () => {
    const user = await createUser('user')
    const headers = await signIn(user.email)
    const target = await createUser('user')
    await expect(auth.api.adminUpdateUser({ body: { userId: target.id, data: { name: 'Hacked' } }, headers }))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(storedNames(target.email)).toEqual({ name: 'Anna', last_name: 'Nowak' })
  })

  it('are allowed for an account with several roles including admin', async () => {
    const admin = await createUser('user,admin')
    const headers = await signIn(admin.email)
    const target = await createUser('user')
    const updated = await auth.api.adminUpdateUser({ body: { userId: target.id, data: { name: 'Ola' } }, headers })
    expect(updated).toMatchObject({ name: 'Ola' })
  })
})
