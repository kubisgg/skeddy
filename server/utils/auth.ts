import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { admin } from 'better-auth/plugins'
import * as schema from '../database/schema.ts'
import { lastNameProblem, maxPasswordLength, minPasswordLength, passwordProblem } from '../../shared/utils/account-rules.ts'
import { requireAuthSecret } from './auth-secret.ts'
import { resolveAuthUrl } from './auth-url.ts'
import { useDb } from './db.ts'

/** Returns the single proxy header named in TRUSTED_IP_HEADER, or an empty list so client-supplied headers are ignored. */
export function trustedIpHeaders() {
  const header = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase()
  if (!header) {
    return []
  }
  if (!/^[a-z0-9-]+$/.test(header)) {
    throw new Error('TRUSTED_IP_HEADER must be a single HTTP header name (for example cf-connecting-ip or x-real-ip).')
  }
  return [header]
}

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
      last_name: { type: 'string', required: true, input: false }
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
  plugins: [admin()]
})
