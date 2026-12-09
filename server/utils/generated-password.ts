// Lowercase letters and digits without 0/o and 1/l, which look alike when read aloud or retyped.
// 32 characters, so masking a random byte with 31 picks each one with equal probability.
export const generatedPasswordAlphabet = 'abcdefghijkmnpqrstuvwxyz23456789'

/** Returns a one-time password like `k7mq-x3fa-29wd` (60 random bits). */
export function generatePassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const characters = Array.from(bytes, byte => generatedPasswordAlphabet[byte & 31])
  return [0, 4, 8].map(start => characters.slice(start, start + 4).join('')).join('-')
}
