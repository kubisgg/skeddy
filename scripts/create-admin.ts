import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { parseArgs } from 'node:util'

const minPasswordLength = 8

const { values } = parseArgs({
  options: {
    'email': { type: 'string' },
    'first-name': { type: 'string' },
    'last-name': { type: 'string' }
  }
})

// Readline writes through this stream, which lets password prompts swallow the echoed keystrokes.
let muted = false
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!muted) {
      stdout.write(chunk, encoding)
    }
    callback()
  }
})
const prompt = createInterface({ input: stdin, output, terminal: stdin.isTTY })
// The iterator buffers lines that arrive before a prompt is shown, which piped input relies on.
const lines = prompt[Symbol.asyncIterator]()

async function nextLine() {
  const { value, done } = await lines.next()
  if (done) {
    console.error('\nInput ended before all answers were given.')
    process.exit(1)
  }
  return value
}

async function ask(question: string) {
  prompt.setPrompt(question)
  prompt.prompt()
  return (await nextLine()).trim()
}

async function askHidden(question: string) {
  prompt.setPrompt('')
  stdout.write(question)
  muted = true
  try {
    return await nextLine()
  } finally {
    muted = false
    stdout.write('\n')
  }
}

async function askUntilValid(read: () => Promise<string>, validate: (value: string) => string | undefined) {
  for (;;) {
    const value = await read()
    const problem = validate(value)
    if (!problem) {
      return value
    }
    console.error(problem)
  }
}

function validateEmail(value: string) {
  return value.includes('@') ? undefined : 'Enter a valid email address.'
}

function validateRequired(label: string) {
  return (value: string) => value ? undefined : `${label} cannot be empty.`
}

// Flags skip the prompt, so they get the same checks before any question is asked.
for (const [value, validate] of [
  [values.email, validateEmail],
  [values['first-name'], validateRequired('First name')],
  [values['last-name'], validateRequired('Last name')]
] as const) {
  const problem = value === undefined ? undefined : validate(value.trim())
  if (problem) {
    console.error(problem)
    process.exit(1)
  }
}

const email = values.email?.trim() ?? await askUntilValid(() => ask('Email: '), validateEmail)
const name = values['first-name']?.trim() ?? await askUntilValid(() => ask('First name: '), validateRequired('First name'))
const last_name = values['last-name']?.trim() ?? await askUntilValid(() => ask('Last name: '), validateRequired('Last name'))

let password = ''
for (;;) {
  password = await askUntilValid(
    () => askHidden(`Password (min. ${minPasswordLength} characters): `),
    value => value.length >= minPasswordLength ? undefined : `Password must have at least ${minPasswordLength} characters.`
  )
  if (await askHidden('Repeat password: ') === password) {
    break
  }
  console.error('Passwords do not match.')
}
prompt.close()

// The script never builds redirect URLs, so any origin silences Better Auth's missing base URL warning.
process.env.BETTER_AUTH_URL ||= 'http://localhost:3000'
const { auth } = await import('../server/utils/auth.ts')

try {
  const { user } = await auth.api.createUser({
    body: { email, password, role: 'admin', name, data: { last_name } }
  })
  console.log(`Created admin ${user.email}`)
} catch (error) {
  console.error('Could not create the account:', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
