import { adminClient, inferAdditionalFields } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/vue'
import type { auth } from '~~/server/utils/auth'

export const authClient = createAuthClient({
  plugins: [adminClient(), inferAdditionalFields<typeof auth>()]
})

/** Signs out and throws on any failure: the client only throws on network errors and returns HTTP errors as `{ error }`. */
export async function signOut() {
  const { error } = await authClient.signOut()
  if (error) {
    throw new Error(error.message ?? `Sign-out failed with status ${error.status}`)
  }
}
