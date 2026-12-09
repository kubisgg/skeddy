import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    tempRoot: string
  }
}

/** One temporary directory per run, removed at the end, holds every database and file the tests create. */
export default function setup(project: TestProject) {
  const root = mkdtempSync(join(tmpdir(), 'skeddy-test-'))
  project.provide('tempRoot', root)
  return () => rmSync(root, { recursive: true, force: true })
}
