// registerEndpoint handlers run without Nitro's auto-imports, so readBody is missing; h3 keeps the raw body here.
export async function readJsonBody(event: unknown) {
  return await new Response((event as { _requestBody: ReadableStream })._requestBody).json()
}
