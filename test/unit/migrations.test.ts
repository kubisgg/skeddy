import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('server/database/migrations matches schema.ts (run `pnpm db:generate` after changing the schema)', () => {
  const out = mkdtempSync(join(tmpdir(), 'skeddy-migrations-'))
  execFileSync('pnpm', ['exec', 'drizzle-kit', 'generate', '--dialect', 'sqlite', '--schema', './server/database/schema.ts', '--out', out, '--name', 'init'], { stdio: 'pipe' })

  const committed = readFileSync('server/database/migrations/0000_init.sql', 'utf8')
  expect(readFileSync(join(out, '0000_init.sql'), 'utf8')).toBe(committed)
}, 60_000)
