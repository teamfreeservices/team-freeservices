import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Values come from .env (SUPABASE_URL, SUPABASE_ANON_KEY) and are injected at
// build time by vite.config.ts. When they are empty, cloud sync stays off and
// the hub works as a local-only tool.
function readEnv(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

const url = readEnv(typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '')
const anonKey = readEnv(typeof __SUPABASE_ANON_KEY__ !== 'undefined' ? __SUPABASE_ANON_KEY__ : '')

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null

export const isSupabaseConfigured = Boolean(supabase)

// Username + password login uses Supabase email/password under the hood.
// Supabase needs an email address, so a username is turned into an ASCII-only
// address like "u-<hex>@users.toolhub.app". The hex part is the UTF-8 username,
// so Korean and other languages work. No email is ever sent.
export const USERNAME_DOMAIN = 'users.toolhub.app'

function toHex(text: string): string {
  let out = ''
  for (const byte of new TextEncoder().encode(text)) out += byte.toString(16).padStart(2, '0')
  return out
}

function fromHex(hex: string): string {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return new TextDecoder().decode(bytes)
}

function cleanUsername(username: string): string {
  return username.trim().normalize('NFC').toLowerCase()
}

export function usernameToEmail(username: string): string {
  return `u-${toHex(cleanUsername(username))}@${USERNAME_DOMAIN}`
}

// Old accounts used the plain username as the address (ASCII only).
export function legacyUsernameToEmail(username: string): string | null {
  const name = cleanUsername(username)
  return /^[a-z0-9._-]+$/.test(name) ? `${name}@${USERNAME_DOMAIN}` : null
}

export function emailToUsername(email: string | null | undefined): string {
  if (!email) return ''
  const at = email.indexOf('@')
  const local = at > 0 ? email.slice(0, at) : email
  if (local.startsWith('u-')) {
    const hex = local.slice(2)
    if (hex.length > 0 && hex.length % 2 === 0 && /^[0-9a-f]+$/.test(hex)) {
      try {
        return fromHex(hex)
      } catch {
        return local
      }
    }
  }
  return local
}

// Returns an error message, or null when the username is valid.
export function validateUsername(raw: string): string | null {
  const name = cleanUsername(raw)
  if (name.length < 2) return 'Use at least 2 characters for the username.'
  if (name.length > 24) return 'Use at most 24 characters for the username.'
  if (!/^[\p{L}\p{N}._-]+$/u.test(name)) return 'Use letters (Korean is fine), numbers, dot, dash or underscore.'
  return null
}
