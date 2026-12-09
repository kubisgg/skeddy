import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { tempDir } from './support/env.ts'

it('server/database/migrations matches schema.ts (run `pnpm db:generate` after changing the schema)', () => {
  const out = tempDir()
  execFileSync('pnpm', ['exec', 'drizzle-kit', 'generate', '--dialect', 'sqlite', '--schema', './server/database/schema.ts', '--out', out, '--name', 'init'], { stdio: 'pipe' })

  const committed = readFileSync('server/database/migrations/0000_init.sql', 'utf8')
  expect(readFileSync(join(out, '0000_init.sql'), 'utf8')).toBe(committed)
}, 60_000)
