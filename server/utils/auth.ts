import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api'
import { admin } from 'better-auth/plugins'
import * as schema from '../database/schema.ts'
import { emailProblem, lastNameProblem, maxPasswordLength, minPasswordLength, passwordProblem } from '../../shared/utils/account-rules.ts'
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
      // Set when the owner creates the account or resets its password; cleared by POST /api/panel/password.
      must_change_password: { type: 'boolean', required: false, defaultValue: false, input: false }
    }
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // The admin plugin writes users without checking the password policy, our email limit or our additional fields.
      let problem: string | undefined
      if (ctx.path === '/admin/create-user') {
        problem = emailProblem(String(ctx.body?.email ?? '')) ?? passwordProblem(String(ctx.body?.password ?? '')) ?? lastNameProblem(ctx.body?.data?.last_name)
      } else if (ctx.path === '/admin/update-user' && ctx.body?.data) {
        const { data } = ctx.body
        problem = ('email' in data ? emailProblem(String(data.email)) : undefined)
          ?? ('last_name' in data ? lastNameProblem(data.last_name) : undefined)
      } else if (ctx.path === '/change-password' && (await getSessionFromCtx(ctx))?.user.must_change_password) {
        // POST /api/panel/password is the only way out of a required change: it also ends the other sessions
        // opened with the temporary password, which change-password keeps unless the client asks otherwise.
        throw new APIError('FORBIDDEN', { message: 'Set the new password in the panel first' })
      }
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
  plugins: [admin({
    // Checked only when a session is created, i.e. after a correct password, so it does not reveal which accounts exist.
    bannedUserMessage: 'This account is inactive. Contact the salon owner.'
  })]
})
