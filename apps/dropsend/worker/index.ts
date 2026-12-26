import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

// DropSend Worker: short-lived text codes (KV, 10 min) and small files (KV, 24 h).
// R2 is not enabled on this Cloudflare account, so file bytes also live in KV.
type Env = {
  ASSETS: Fetcher
  KV: KVNamespace
}

const TEXT_TTL_SECONDS = 600
const FILE_TTL_SECONDS = 86400
const MAX_TEXT = 20_000
const MAX_FILE = 10 * 1024 * 1024
const RATE_LIMIT = 30
const RATE_WINDOW_SECONDS = 60

const app = new Hono<{ Bindings: Env }>()

app.use(
  '/api/send',
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.json({ error: 'Text is too large. Max 20,000 characters.' }, 413),
  }),
)

// Reject very large file uploads before the body is parsed.
app.use('/api/file', async (c, next) => {
  const length = Number(c.req.header('content-length') ?? '0')
  if (Number.isFinite(length) && length > MAX_FILE + 64 * 1024) {
    return c.json({ error: 'File is too large. Max 10 MB.' }, 413)
  }
  await next()
})

app.get('/api/health', (c) => c.json({ ok: true }))

function makeCode(): string {
  const bytes = new Uint8Array(1)
  crypto.getRandomValues(bytes)
  // 0..999999 as six digits.
  const value = ((bytes[0] << 16) | (crypto.getRandomValues(new Uint8Array(2))[0] << 8) | 0) % 1_000_000
  return value.toString().padStart(6, '0')
}

async function makeUniqueCode(kv: KVNamespace): Promise<string | null> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = makeCode()
    const existing = await kv.get(`code:${code}`)
    if (!existing) return code
  }
  return null
}

// Simple per-IP rate limit for send actions (KV is eventually consistent).
async function overLimit(c: { req: { header: (name: string) => string | undefined }; env: Env }): Promise<boolean> {
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown'
  const key = `rl:${ip}`
  const count = Number((await c.env.KV.get(key)) ?? '0')
  if (count >= RATE_LIMIT) return true
  await c.env.KV.put(key, String(count + 1), { expirationTtl: RATE_WINDOW_SECONDS })
  return false
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function cleanFileName(raw: string): string {
  const name = raw.replace(/[\\/\r\n\t]/g, '_').trim()
  return (name || 'file').slice(0, 180)
}

type Entry =
  | { type: 'text'; text: string; expiresAt: number }
  | { type: 'file'; name: string; mime: string; size: number; data: string; expiresAt: number }

async function readEntry(kv: KVNamespace, code: string): Promise<Entry | null> {
  if (!/^\d{6}$/.test(code)) return null
  const raw = await kv.get(`code:${code}`)
  if (!raw) return null
  try {
    const entry = JSON.parse(raw) as Entry
    if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt < Date.now()) return null
    return entry
  } catch {
    return null
  }
}

app.post('/api/send', async (c) => {
  if (await overLimit(c)) return c.json({ error: 'Too many sends. Wait a minute and try again.' }, 429)
  const body = await c.req.json<{ text?: unknown }>().catch(() => null)
  const text = typeof body?.text === 'string' ? body.text : ''
  if (!text.trim()) return c.json({ error: 'Enter text, a link or a code snippet.' }, 400)
  if (text.length > MAX_TEXT) return c.json({ error: 'Text is too large. Max 20,000 characters.' }, 400)

  const code = await makeUniqueCode(c.env.KV)
  if (!code) return c.json({ error: 'Could not make a code. Try again.' }, 500)
  const entry: Entry = { type: 'text', text, expiresAt: Date.now() + TEXT_TTL_SECONDS * 1000 }
  await c.env.KV.put(`code:${code}`, JSON.stringify(entry), { expirationTtl: TEXT_TTL_SECONDS })
  return c.json({ code, expiresIn: TEXT_TTL_SECONDS })
})

app.post('/api/file', async (c) => {
  if (await overLimit(c)) return c.json({ error: 'Too many sends. Wait a minute and try again.' }, 429)
  const form = await c.req.formData().catch(() => null)
  const file = form?.get('file')
  if (!file || typeof file === 'string') return c.json({ error: 'Choose a file first.' }, 400)
  if (file.size === 0) return c.json({ error: 'That file is empty.' }, 400)
  if (file.size > MAX_FILE) return c.json({ error: 'File is too large. Max 10 MB.' }, 413)

  const code = await makeUniqueCode(c.env.KV)
  if (!code) return c.json({ error: 'Could not make a code. Try again.' }, 500)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const entry: Entry = {
    type: 'file',
    name: cleanFileName(file.name),
    mime: file.type || 'application/octet-stream',
    size: bytes.length,
    data: bytesToBase64(bytes),
    expiresAt: Date.now() + FILE_TTL_SECONDS * 1000,
  }
  await c.env.KV.put(`code:${code}`, JSON.stringify(entry), { expirationTtl: FILE_TTL_SECONDS })
  return c.json({ code, name: entry.name, size: entry.size, expiresIn: FILE_TTL_SECONDS })
})

app.get('/api/get/:code', async (c) => {
  const entry = await readEntry(c.env.KV, c.req.param('code'))
  if (!entry) return c.json({ error: 'Code not found or expired.' }, 404)
  if (entry.type === 'text') return c.json({ type: 'text', text: entry.text })
  return c.json({ type: 'file', name: entry.name, mime: entry.mime, size: entry.size })
})

// Download a file. The entry stays until its 24 h TTL runs out.
app.get('/api/file/:code', async (c) => {
  const entry = await readEntry(c.env.KV, c.req.param('code'))
  if (!entry) return c.json({ error: 'Code not found or expired.' }, 404)
  if (entry.type !== 'file') return c.json({ error: 'This code is not a file.' }, 400)
  const bytes = base64ToBytes(entry.data)
  return new Response(bytes, {
    headers: {
      'Content-Type': entry.mime,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(entry.name)}`,
      'Cache-Control': 'no-store',
    },
  })
})

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
