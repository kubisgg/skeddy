import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { admin } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import * as schema from '../database/schema.ts'
import { lastNameProblem, maxPasswordLength, minPasswordLength, passwordProblem } from '../../shared/utils/account-rules.ts'
import { trustedIpHeaders } from './auth-ip.ts'
import { requireAuthSecret } from './auth-secret.ts'
import { resolveAuthUrl } from './auth-url.ts'
import { useDb } from './db.ts'

export const auth = betterAuth({
  // Without it Better Auth signs sessions and tokens with a public fallback secret in development.
  secret: requireAuthSecret(),
  // Without it in production Better Auth defaults to __Secure- cookies, which browsers drop over plain HTTP.
  baseURL: resolveAuthUrl(),
  database: drizzleAdapter(useDb(), { provider: 'sqlite', schema }),
  advanced: {
    ipAddress: {
      // Better Auth defaults to X-Forwarded-For, which any client can spoof without a trusted reverse proxy.
      ipAddressHeaders: trustedIpHeaders()
    }
  },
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
      last_name: { type: 'string', required: true, input: false },
      // Set when the owner creates the account or resets its password; cleared by a successful change-password.
      must_change_password: { type: 'boolean', required: false, defaultValue: false, input: false }
    }
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // The admin plugin writes users without checking the password policy or our additional fields.
      let problem: string | undefined
      if (ctx.path === '/admin/create-user') {
        problem = passwordProblem(String(ctx.body?.password ?? '')) ?? lastNameProblem(ctx.body?.data?.last_name)
      } else if (ctx.path === '/admin/update-user' && ctx.body?.data && 'last_name' in ctx.body.data) {
        problem = lastNameProblem(ctx.body.data.last_name)
      } else if (ctx.path === '/change-password' && ctx.body?.newPassword === ctx.body?.currentPassword) {
        // Otherwise the forced change could keep the password the owner has seen.
        problem = 'The new password must differ from the current one.'
      }
      if (problem) {
        throw new APIError('BAD_REQUEST', { message: problem })
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned
      if (ctx.path === '/change-password' && !(returned instanceof APIError)) {
        const { user } = returned as { user: { id: string } }
        useDb().update(schema.user).set({ must_change_password: false }).where(eq(schema.user.id, user.id)).run()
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
  plugins: [admin({
    // Checked only when a session is created, i.e. after a correct password, so it does not reveal which accounts exist.
    bannedUserMessage: 'This account is inactive. Contact the salon owner.'
  })]
})
