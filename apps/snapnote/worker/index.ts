import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

// SnapNote Worker: auth check with Supabase, notes stored in D1 per user.
type Env = {
  ASSETS: Fetcher
  DB: D1Database
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
}

type NoteRow = {
  id: string
  title: string
  body: string
  updated_at: number
  deleted: number
}

type NoteInput = {
  id: string
  title: string
  body: string
  updatedAt: number
  deleted?: boolean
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

async function listNotes(db: D1Database, userId: string): Promise<NoteRow[]> {
  const { results } = await db
    .prepare('SELECT id, title, body, updated_at, deleted FROM notes WHERE user_id = ?')
    .bind(userId)
    .all<NoteRow>()
  return results ?? []
}

function toJson(row: NoteRow) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    updatedAt: row.updated_at,
    deleted: Boolean(row.deleted),
  }
}

app.get('/api/notes', async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: 'Sign in first.' }, 401)
  const rows = await listNotes(c.env.DB, userId)
  return c.json({ notes: rows.map(toJson) })
})

// Upsert the client's notes (newest updatedAt wins), then return every note.
app.post('/api/sync', async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: 'Sign in first.' }, 401)
  const body = await c.req.json<{ notes?: unknown }>().catch(() => null)
  const raw = Array.isArray(body?.notes) ? body.notes : null
  if (!raw) return c.json({ error: 'notes must be a list.' }, 400)
  if (raw.length > 2000) return c.json({ error: 'Too many notes.' }, 400)

  const notes: NoteInput[] = []
  for (const item of raw as Partial<NoteInput>[]) {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 80) return c.json({ error: 'Bad note id.' }, 400)
    if (typeof item.body !== 'string') return c.json({ error: 'Bad note body.' }, 400)
    const title = typeof item.title === 'string' ? item.title.slice(0, 120) : ''
    const updatedAt = Number.isFinite(item.updatedAt) ? Number(item.updatedAt) : Date.now()
    notes.push({
      id: item.id,
      title,
      body: item.body.slice(0, 200_000),
      updatedAt,
      deleted: Boolean(item.deleted),
    })
  }

  const statement = c.env.DB.prepare(
    `INSERT INTO notes (id, user_id, title, body, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, id) DO UPDATE SET
       title = excluded.title,
       body = excluded.body,
       updated_at = excluded.updated_at,
       deleted = excluded.deleted
     WHERE excluded.updated_at > notes.updated_at`,
  )
  // D1 batch statements in small groups.
  for (let i = 0; i < notes.length; i += 40) {
    const chunk = notes.slice(i, i + 40).map((note) =>
      statement.bind(note.id, userId, note.title, note.body, note.updatedAt, note.deleted ? 1 : 0),
    )
    await c.env.DB.batch(chunk)
  }

  const rows = await listNotes(c.env.DB, userId)
  return c.json({ notes: rows.map(toJson) })
})

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
