import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

// TimeGrid Worker: auth check with Supabase, one state document per user in D1.
type Env = {
  ASSETS: Fetcher
  DB: D1Database
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
}

type StateRow = {
  data: string
  updated_at: number
}

const app = new Hono<{ Bindings: Env }>()

app.use(
  '/api/*',
  bodyLimit({
    maxSize: 512 * 1024,
    onError: (c) => c.json({ error: 'Request is too large.' }, 413),
  }),
)

app.get('/api/health', (c) => c.json({ ok: true }))

// Returns the Supabase user id for the bearer token, or null.
async function getUserId(c: { req: { header: (name: string) => string | undefined }; env: Env }): Promise<string | null> {
  const header = c.req.header('Authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return null
  try {
    const res = await fetch(`${c.env.SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: c.env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
      },
    })
    if (!res.ok) return null
    const user = (await res.json()) as { id?: unknown }
    return typeof user.id === 'string' ? user.id : null
  } catch {
    return null
  }
}

async function readState(db: D1Database, userId: string): Promise<StateRow | null> {
  return await db
    .prepare('SELECT data, updated_at FROM states WHERE user_id = ?')
    .bind(userId)
    .first<StateRow>()
}

app.get('/api/state', async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: 'Sign in first.' }, 401)
  const row = await readState(c.env.DB, userId)
  if (!row) return c.json({ state: null })
  let data: unknown = null
  try {
    data = JSON.parse(row.data)
  } catch {
    data = null
  }
  return c.json({ state: { data, updatedAt: row.updated_at } })
})

// Newest updatedAt wins. Returns the stored state after the attempt.
app.post('/api/sync', async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: 'Sign in first.' }, 401)
  const body = await c.req.json<{ data?: unknown; updatedAt?: unknown }>().catch(() => null)
  if (!body || typeof body.data !== 'object' || body.data === null) {
    return c.json({ error: 'data must be an object.' }, 400)
  }
  const updatedAt = Number.isFinite(body.updatedAt) ? Number(body.updatedAt) : Date.now()
  const payload = JSON.stringify(body.data)
  if (payload.length > 200_000) return c.json({ error: 'State is too large.' }, 413)

  await c.env.DB.prepare(
    `INSERT INTO states (user_id, data, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       data = excluded.data,
       updated_at = excluded.updated_at
     WHERE excluded.updated_at > states.updated_at`,
  )
    .bind(userId, payload, updatedAt)
    .run()

  const row = await readState(c.env.DB, userId)
  if (!row) return c.json({ state: null })
  let data: unknown = null
  try {
    data = JSON.parse(row.data)
  } catch {
    data = null
  }
  return c.json({ state: { data, updatedAt: row.updated_at } })
})

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
