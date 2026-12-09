import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { describe, expect, it, vi } from 'vitest'
import { testSecret, useTempDatabase } from './support/env.ts'

// The scripts run as separate processes, the way `pnpm db:reset` and `pnpm admin:create` start them.
function run(script: string, { args = [] as string[], input = '', env = {} as Record<string, string | undefined> } = {}) {
  const result = spawnSync(process.execPath, [`scripts/${script}`, ...args], {
    input,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, BETTER_AUTH_SECRET: testSecret, DATABASE_PATH: process.env.DATABASE_PATH, ...env },
    timeout: 30_000
  })
  return { code: result.status, stdout: result.stdout, stderr: result.stderr }
}

function users(path: string) {
  const sqlite = new Database(path, { readonly: true })
  const rows = sqlite.prepare('select email, name, last_name, role from user order by email').all()
  sqlite.close()
  return rows
}

// Each run starts Node and hashes passwords with scrypt, which takes seconds on a busy CI runner.
vi.setConfig({ testTimeout: 30_000 })

describe('reset-db', () => {
  it('recreates the database with the two test accounts', () => {
    const path = useTempDatabase()
    expect(run('reset-db.ts').code).toBe(0)
    const sqlite = new Database(path)
    sqlite.prepare(`insert into user (id, name, last_name, email) values ('stale', 'Stale', 'Row', 'stale@skeddy.test')`).run()
    sqlite.close()

    const { code, stdout } = run('reset-db.ts')
    expect(code).toBe(0)
    expect(stdout).toContain(`Deleted ${path}`)
    expect(stdout).toContain('Created admin admin@skeddy.local / ZAQ!2wsx')
    expect(stdout).toContain('Created user user@skeddy.local / ZAQ!2wsx')
    expect(users(path)).toEqual([
      { email: 'admin@skeddy.local', name: 'Admin', last_name: 'Account', role: 'admin' },
      { email: 'user@skeddy.local', name: 'User', last_name: 'Account', role: 'user' }
    ])
  })

  it('removes the WAL side files of the old database', () => {
    const path = useTempDatabase()
    expect(run('reset-db.ts').code).toBe(0)
    writeFileSync(`${path}-shm`, 'stale')
    writeFileSync(`${path}-wal`, 'stale')
    expect(run('reset-db.ts').code).toBe(0)
    expect(users(path)).toHaveLength(2)
  })

  it('refuses to run with NODE_ENV=production and keeps the database', () => {
    const path = useTempDatabase()
    expect(run('reset-db.ts').code).toBe(0)
    const { code, stderr } = run('reset-db.ts', { env: { NODE_ENV: 'production' } })
    expect(code).toBe(1)
    expect(stderr).toContain('Refusing to reset the database with NODE_ENV=production.')
    expect(existsSync(path)).toBe(true)
  })

  it('checks the secret before deleting anything', () => {
    const path = useTempDatabase()
    expect(run('reset-db.ts').code).toBe(0)
    const { code, stderr } = run('reset-db.ts', { env: { BETTER_AUTH_SECRET: '' } })
    expect(code).toBe(1)
    expect(stderr).toContain('BETTER_AUTH_SECRET is not set.')
    expect(users(path)).toHaveLength(2)
  })
})

describe('create-admin', () => {
  const password = 'admin-pass-1'

  function createAdmin(input: string, args: string[] = []) {
    return run('create-admin.ts', { args, input })
  }

  it('creates an admin from piped answers', () => {
    const path = useTempDatabase()
    const { code, stdout } = createAdmin(['ola@skeddy.test', 'Ola', 'Nowak', password, password].join('\n') + '\n')
    expect(code).toBe(0)
    expect(stdout).toContain('Created admin ola@skeddy.test')
    expect(stdout).not.toContain(password)
    expect(users(path)).toEqual([{ email: 'ola@skeddy.test', name: 'Ola', last_name: 'Nowak', role: 'admin' }])
  })

  it('takes the details from flags and trims them', () => {
    const path = useTempDatabase()
    const { code } = createAdmin(`${password}\n${password}\n`, ['--email', ' ola@skeddy.test ', '--first-name', ' Ola ', '--last-name', ' Nowak '])
    expect(code).toBe(0)
    expect(users(path)).toEqual([{ email: 'ola@skeddy.test', name: 'Ola', last_name: 'Nowak', role: 'admin' }])
  })

  it('asks again until every answer is valid', () => {
    const path = useTempDatabase()
    const answers = [
      'bad@', 'ola@skeddy.test',
      '  ', 'Ola',
      '', 'Nowak',
      'short', password, 'different-pass',
      password, password
    ]
    const { code, stderr } = createAdmin(answers.join('\n') + '\n')
    expect(code).toBe(0)
    expect(stderr.split('\n').filter(Boolean)).toEqual([
      'Enter a valid email address.',
      'First name cannot be empty.',
      'Last name cannot be empty.',
      'Password must have at least 8 characters.',
      'Passwords do not match.'
    ])
    expect(users(path)).toHaveLength(1)
  })

  it.each([
    [['--email', 'bad@'], 'Enter a valid email address.'],
    [['--first-name', '  '], 'First name cannot be empty.'],
    [['--last-name', ''], 'Last name cannot be empty.']
  ])('rejects the flags %j before asking anything', (args, message) => {
    const path = useTempDatabase()
    const { code, stdout, stderr } = createAdmin('', args)
    expect(code).toBe(1)
    expect(stderr.trim()).toBe(message)
    expect(stdout).toBe('')
    expect(existsSync(path)).toBe(false)
  })

  it('stops when the input ends early', () => {
    const path = useTempDatabase()
    const { code, stderr } = createAdmin('ola@skeddy.test\nOla\n')
    expect(code).toBe(1)
    expect(stderr).toContain('Input ended before all answers were given.')
    expect(existsSync(path)).toBe(false)
  })

  it('reports a taken email', () => {
    useTempDatabase()
    const input = `${password}\n${password}\n`
    const args = ['--email', 'ola@skeddy.test', '--first-name', 'Ola', '--last-name', 'Nowak']
    expect(createAdmin(input, args).code).toBe(0)

    const { code, stderr } = createAdmin(input, args)
    expect(code).toBe(1)
    expect(stderr).toMatch(/^Could not create the account: .*already exists/m)
  })

  it('needs the secret', () => {
    useTempDatabase()
    const { code, stderr } = run('create-admin.ts', {
      args: ['--email', 'ola@skeddy.test', '--first-name', 'Ola', '--last-name', 'Nowak'],
      input: `${password}\n${password}\n`,
      env: { BETTER_AUTH_SECRET: undefined }
    })
    expect(code).toBe(1)
    expect(stderr).toContain('BETTER_AUTH_SECRET is not set.')
  })
})
