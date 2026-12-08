import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { admin } from 'better-auth/plugins'
import * as schema from '../database/schema.ts'
import { maxPasswordLength, minPasswordLength, passwordProblem } from '../../shared/utils/account-rules.ts'
import { useDb } from './db.ts'

// Without it Better Auth signs sessions and tokens with a public fallback secret in development.
const secret = process.env.BETTER_AUTH_SECRET?.trim()
if (!secret) {
  throw new Error('BETTER_AUTH_SECRET is not set. Copy .env.example to .env and set it.')
}

export const auth = betterAuth({
  secret,
  database: drizzleAdapter(useDb(), { provider: 'sqlite', schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength,
    maxPasswordLength
  },
  user: {
    // `name` holds the first name.
    additionalFields: {
      // input: false keeps it out of the self-service updateUser endpoint; admins set it via the admin plugin.
      last_name: { type: 'string', required: true, input: false }
    }
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // The admin plugin creates accounts without checking the password policy or our required fields.
      if (ctx.path !== '/admin/create-user') {
        return
      }
      const problem = passwordProblem(String(ctx.body?.password ?? ''))
        ?? (String(ctx.body?.data?.last_name ?? '').trim() ? undefined : 'last_name is required.')
      if (problem) {
        throw new APIError('BAD_REQUEST', { message: problem })
      }
    })
  },
  databaseHooks: {
    user: {
      update: {
        before: async (data, ctx) => {
          // Better Auth always lets users edit their own `name`; names are admin-managed here.
          // updateUser passes every body key, so an untouched name arrives as undefined.
          if (ctx?.path === '/update-user' && data.name !== undefined) {
            throw new APIError('FORBIDDEN', { message: 'Only an admin can change the name' })
          }
        }
      }
    }
  },
  plugins: [admin()]
})
