import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Same Supabase project as OneDeck and SnapNote, so one account works everywhere.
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

// Username + password login uses Supabase email/password under the hood.
// A username becomes an ASCII-only address like "u-<hex>@users.toolhub.app".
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

export function validateUsername(raw: string): string | null {
  const name = cleanUsername(raw)
  if (name.length < 2) return 'Use at least 2 characters for the username.'
  if (name.length > 24) return 'Use at most 24 characters for the username.'
  if (!/^[\p{L}\p{N}._-]+$/u.test(name)) return 'Use letters (Korean is fine), numbers, dot, dash or underscore.'
  return null
}
