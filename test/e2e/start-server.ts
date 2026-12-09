import { spawn, spawnSync } from 'node:child_process'

// Sets NODE_ENV per process instead of through the shell, which `VAR=value cmd` would tie to Unix:
// the reset refuses to run in production, and the built server should run as production.
const reset = spawnSync(process.execPath, ['scripts/reset-db.ts'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'development' } })
if (reset.status !== 0) {
  process.exit(reset.status ?? 1)
}

const server = spawn(process.execPath, ['.output/server/index.mjs'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } })
server.on('exit', code => process.exit(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.kill(signal))
}
