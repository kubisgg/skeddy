import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { admin } from 'better-auth/plugins'
import * as schema from '../database/schema.ts'
import { useDb } from './db.ts'

export const auth = betterAuth({
  database: drizzleAdapter(useDb(), { provider: 'sqlite', schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true
  },
  user: {
    // `name` holds the first name.
    additionalFields: {
      // input: false keeps it out of the self-service updateUser endpoint; admins set it via the admin plugin.
      last_name: { type: 'string', required: true, input: false }
    }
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
