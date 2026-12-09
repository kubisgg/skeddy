import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Each run seeds its own database, so a second run in the same checkout cannot delete the first one's.
const dataDir = mkdtempSync(join(tmpdir(), 'skeddy-e2e-'))
const env = { ...process.env, DATABASE_PATH: join(dataDir, 'skeddy.sqlite') }

// NODE_ENV is set per process rather than with `VAR=value cmd`, which only Unix shells understand:
// the reset refuses to run in production, and the built server should run as production.
const reset = spawnSync(process.execPath, ['scripts/reset-db.ts'], { stdio: 'inherit', env: { ...env, NODE_ENV: 'development' } })
if (reset.status !== 0) {
  rmSync(dataDir, { recursive: true, force: true })
  process.exit(reset.status ?? 1)
}

const server = spawn(process.execPath, ['.output/server/index.mjs'], { stdio: 'inherit', env: { ...env, NODE_ENV: 'production' } })
server.on('exit', (code) => {
  rmSync(dataDir, { recursive: true, force: true })
  process.exit(code ?? 1)
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.kill(signal))
}
