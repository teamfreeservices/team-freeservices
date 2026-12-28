import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { renderMarkdown } from './lib/markdown'
import {
  emailToUsername,
  legacyUsernameToEmail,
  supabase,
  usernameToEmail,
  validateUsername,
} from './lib/supabase'

type Note = { id: string; title: string; body: string; updatedAt: number; deleted?: boolean }
type SyncStatus = 'local' | 'syncing' | 'synced' | 'error'

const STORAGE_KEY = 'snapnote.notes.v1'
const ACTIVE_KEY = 'snapnote.active.v1'

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `n-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function newNote(): Note {
  return { id: makeId(), title: '', body: '', updatedAt: Date.now() }
}

function deriveTitle(body: string): string {
  const line = body.split(/\r?\n/).find((item) => item.trim().length > 0) ?? ''
  let clean = line.trim()
  // Drop markdown markers only, never real words or numbers like "2026".
  clean = clean.replace(/^(?:>\s*)+/, '')
  clean = clean.replace(/^#{1,6}\s+/, '')
  clean = clean.replace(/^(?:[-*+]|\d+[.)])\s+/, '')
  clean = clean.replace(/^\[[ xX]\]\s+/, '')
  clean = clean.replace(/[*`_~[\]]/g, '').trim()
  return clean.slice(0, 60)
}

function loadNotes(): Note[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (Array.isArray(parsed)) {
      const notes = parsed.filter(
        (item): item is Note =>
          item && typeof item.id === 'string' && typeof item.body === 'string' && typeof item.updatedAt === 'number',
      )
      if (notes.some((note) => !note.deleted)) return notes
    }
  } catch {
    // Broken storage falls back to one fresh note.
  }
  return [newNote()]
}

function saveNotes(notes: Note[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes))
  } catch {
    // Storage may be full or blocked; keep working in memory.
  }
}

function mergeNotes(local: Note[], remote: Note[]): Note[] {
  const map = new Map<string, Note>()
  for (const note of local) map.set(note.id, note)
  for (const note of remote) {
    const current = map.get(note.id)
    if (!current || note.updatedAt >= current.updatedAt) map.set(note.id, note)
  }
  return [...map.values()]
}

function formatDate(time: number): string {
  const date = new Date(time)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) return date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
  return date.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })
}

export default function App() {
  const [notes, setNotes] = useState<Note[]>(loadNotes)
  const notesRef = useRef(notes)
  const [activeId, setActiveId] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [preview, setPreview] = useState(false)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  const [status, setStatus] = useState<SyncStatus>('local')
  const syncTimer = useRef<number | null>(null)

  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  const commitNotes = useCallback((next: Note[]) => {
    notesRef.current = next
    setNotes(next)
    saveNotes(next)
  }, [])

  const visible = useMemo(
    () => notes.filter((note) => !note.deleted).sort((a, b) => b.updatedAt - a.updatedAt),
    [notes],
  )
  const active = visible.find((note) => note.id === activeId) ?? visible[0] ?? null

  useEffect(() => {
    if (active && active.id !== activeId) {
      setActiveId(active.id)
    }
  }, [active, activeId])

  useEffect(() => {
    try {
      if (activeId) localStorage.setItem(ACTIVE_KEY, activeId)
    } catch {
      // Ignore blocked storage.
    }
  }, [activeId])

  // ---- sync ----

  const syncNow = useCallback(
    async (token: string) => {
      const client = supabase
      if (!client) return
      setStatus('syncing')
      try {
        const { data: userData, error: userError } = await client.auth.getUser(token)
        if (userError || !userData.user) throw new Error('No signed-in user.')
        const userId = userData.user.id
        type NoteRow = { id: string; title: string; body: string; updated_at: number; deleted: boolean }
        const { data: rows, error: readError } = await client
          .from('snapnote_notes')
          .select('id, title, body, updated_at, deleted')
          .eq('user_id', userId)
        if (readError) throw readError
        const remote: Note[] = ((rows ?? []) as NoteRow[]).map((row) => ({
          id: row.id,
          title: row.title,
          body: row.body,
          updatedAt: Number(row.updated_at),
          deleted: row.deleted ? true : undefined,
        }))
        // Newest updatedAt wins on this device and in the cloud.
        const merged = mergeNotes(notesRef.current, remote)
        const payload = merged.filter((note) => note.deleted || note.body.trim().length > 0)
        const upserts = payload.map((note) => ({
          id: note.id,
          user_id: userId,
          title: note.title,
          body: note.body,
          updated_at: note.updatedAt,
          deleted: Boolean(note.deleted),
        }))
        for (let i = 0; i < upserts.length; i += 100) {
          const { error: writeError } = await client
            .from('snapnote_notes')
            .upsert(upserts.slice(i, i + 100), { onConflict: 'user_id,id' })
          if (writeError) throw writeError
        }
        if (tokenRef.current !== token) return
        commitNotes(merged)
        setStatus('synced')
      } catch {
        if (tokenRef.current === token) setStatus('error')
      }
    },
    [commitNotes],
  )

  const scheduleSync = useCallback(() => {
    const token = tokenRef.current
    if (!token) return
    if (syncTimer.current) window.clearTimeout(syncTimer.current)
    syncTimer.current = window.setTimeout(() => {
      syncTimer.current = null
      void syncNow(token)
    }, 800)
  }, [syncNow])

  // ---- auth ----

  useEffect(() => {
    const client = supabase
    if (!client) return
    let mounted = true
    const applySession = (accessToken: string | null, email: string | null) => {
      tokenRef.current = accessToken
      setUserEmail(email)
      if (accessToken) void syncNow(accessToken)
      else setStatus('local')
    }
    client.auth.getSession().then(({ data }) => {
      if (!mounted) return
      const session = data.session
      applySession(session?.access_token ?? null, session?.user.email ?? null)
    })
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      applySession(session?.access_token ?? null, session?.user.email ?? null)
    })
    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [syncNow])

  const closeAuth = () => {
    setAuthOpen(false)
    setAuthError('')
    setPassword('')
  }

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault()
    const client = supabase
    if (!client) {
      setAuthError('Cloud sync is not set up yet.')
      return
    }
    setAuthBusy(true)
    setAuthError('')
    try {
      if (authMode === 'signup') {
        const nameProblem = validateUsername(username)
        if (nameProblem) throw new Error(nameProblem)
        if (password.length < 6) throw new Error('Use at least 6 characters for the password.')
        const { data, error } = await client.auth.signUp({
          email: usernameToEmail(username),
          password,
        })
        if (error) throw new Error(error.message)
        if (!data.session) throw new Error('Account made, but sign in did not finish. Try signing in.')
      } else {
        const nameProblem = validateUsername(username)
        if (nameProblem) throw new Error(nameProblem)
        if (!password) throw new Error('Enter your password.')
        const { error } = await client.auth.signInWithPassword({
          email: usernameToEmail(username),
          password,
        })
        if (error) {
          const legacy = legacyUsernameToEmail(username)
          const retry =
            legacy && /invalid login/i.test(error.message)
              ? await client.auth.signInWithPassword({ email: legacy, password })
              : null
          if (!retry || retry.error) throw new Error(error.message)
        }
      }
      closeAuth()
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign in failed.')
    } finally {
      setAuthBusy(false)
    }
  }

  const signOut = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
  }

  // ---- note actions ----

  const addNote = () => {
    const note = newNote()
    commitNotes([note, ...notesRef.current])
    setActiveId(note.id)
    setPreview(false)
  }

  const updateBody = (body: string) => {
    if (!active) return
    const next = notesRef.current.map((note) =>
      note.id === active.id ? { ...note, body, title: deriveTitle(body), updatedAt: Date.now() } : note,
    )
    commitNotes(next)
    scheduleSync()
  }

  const deleteActive = () => {
    if (!active) return
    const next = notesRef.current.map((note) =>
      note.id === active.id ? { ...note, deleted: true, updatedAt: Date.now() } : note,
    )
    if (!next.some((note) => !note.deleted)) next.push(newNote())
    commitNotes(next)
    const rest = next.filter((note) => !note.deleted).sort((a, b) => b.updatedAt - a.updatedAt)
    setActiveId(rest[0]?.id ?? '')
    setPreview(false)
    scheduleSync()
  }

  const exportActive = () => {
    if (!active) return
    const name = (deriveTitle(active.body) || 'note').replace(/[\\/:*?"<>|]/g, '').trim() || 'note'
    const blob = new Blob([active.body], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${name}.md`
    link.click()
    URL.revokeObjectURL(url)
  }

  const usernameLabel = emailToUsername(userEmail)
  const statusText =
    status === 'synced' ? 'Synced' : status === 'syncing' ? 'Syncing…' : status === 'error' ? 'Sync error' : 'Local only'

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent text-[13px] font-bold text-bg">S</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">SnapNote</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportActive}
            disabled={!active}
            className="hidden h-8 items-center rounded-lg border border-line px-3 text-[12px] text-muted transition-colors hover:text-fg disabled:opacity-40 sm:inline-flex"
          >
            Export .md
          </button>
          {userEmail ? (
            <div className="flex items-center gap-2">
              <span
                className="text-[12px] text-muted"
                title={`${usernameLabel} · ${statusText}`}
              >
                <span className="mr-1.5 inline-block size-1.5 rounded-full align-middle bg-accent" />
                {usernameLabel}
              </span>
              <button
                type="button"
                onClick={signOut}
                className="h-8 rounded-lg border border-line px-2.5 text-[12px] text-muted transition-colors hover:text-fg"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthMode('signin')
                setAuthOpen(true)
              }}
              className="h-8 rounded-lg bg-fg px-3 text-[12px] font-medium text-bg transition-opacity hover:opacity-90"
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* Mobile note chips */}
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-4 py-2 sm:hidden">
        <button
          type="button"
          onClick={addNote}
          className="shrink-0 rounded-full border border-line px-3 py-1 text-[12px] text-muted"
        >
          + New
        </button>
        {visible.map((note) => (
          <button
            key={note.id}
            type="button"
            onClick={() => setActiveId(note.id)}
            className={`shrink-0 max-w-[160px] truncate rounded-full px-3 py-1 text-[12px] ${
              note.id === active?.id ? 'bg-white/[0.12] text-fg' : 'text-muted'
            }`}
          >
            {note.title || 'Untitled'}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-line sm:flex lg:w-68">
          <div className="flex items-center justify-between px-4 pb-2 pt-4">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Notes</span>
            <button
              type="button"
              onClick={addNote}
              className="rounded-md px-2 py-1 text-[12px] text-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
              title="New note (local, saved at once)"
            >
              + New
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {visible.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => setActiveId(note.id)}
                className={`mb-0.5 block w-full rounded-lg px-3 py-2 text-left transition-colors ${
                  note.id === active?.id ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <span className="block truncate text-[13px] text-fg">{note.title || 'Untitled'}</span>
                <span className="mt-0.5 block text-[11px] text-faint">{formatDate(note.updatedAt)}</span>
              </button>
            ))}
          </div>
          <div className="border-t border-line px-4 py-3 text-[11px] text-faint">
            {statusText}
            {status === 'local' ? ' · sign in to sync' : ''}
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-4 sm:px-6">
            <div className="min-w-0">
              <div className="truncate text-[12px] text-faint">
                {active ? `${formatDate(active.updatedAt)} · saved` : 'No note'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreview((value) => !value)}
                className={`h-8 rounded-lg px-3 text-[12px] transition-colors ${
                  preview ? 'bg-white/[0.1] text-fg' : 'border border-line text-muted hover:text-fg'
                }`}
              >
                {preview ? 'Edit' : 'Preview'}
              </button>
              <button
                type="button"
                onClick={exportActive}
                className="h-8 rounded-lg border border-line px-3 text-[12px] text-muted transition-colors hover:text-fg sm:hidden"
              >
                .md
              </button>
              <button
                type="button"
                onClick={deleteActive}
                className="h-8 rounded-lg px-2.5 text-[12px] text-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
              >
                Delete
              </button>
            </div>
          </div>

          {active ? (
            preview ? (
              <div
                className="md-preview min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-2 sm:px-6"
                dangerouslySetInnerHTML={{
                  __html: active.body.trim() ? renderMarkdown(active.body) : '<p class="text-faint">Nothing to preview yet.</p>',
                }}
              />
            ) : (
              <textarea
                key={active.id}
                value={active.body}
                onChange={(event) => updateBody(event.target.value)}
                placeholder="Start typing… markdown works here."
                spellCheck={false}
                autoFocus
                className="min-h-0 flex-1 resize-none bg-transparent px-5 pb-10 pt-2 font-mono text-[15px] leading-7 text-fg outline-none placeholder:text-faint sm:px-6"
              />
            )
          ) : (
            <div className="flex flex-1 items-center justify-center text-[13px] text-faint">Press + New to write.</div>
          )}
        </main>
      </div>

      {authOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeAuth()
          }}
        >
          <form
            onSubmit={submitAuth}
            className="w-full max-w-sm rounded-2xl border border-line bg-panel p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
                {authMode === 'signin' ? 'Sign in' : 'Create account'}
              </h2>
              <button
                type="button"
                onClick={closeAuth}
                className="rounded-md px-2 py-1 text-[12px] text-muted hover:text-fg"
              >
                Close
              </button>
            </div>
            <p className="mb-4 text-[12px] leading-5 text-muted">
              Use the same account as OneDeck. Notes save on this device right away and sync after sign in.
            </p>
            <label className="mb-1 block text-[11px] text-faint" htmlFor="snap-username">
              Username
            </label>
            <input
              id="snap-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              className="mb-3 h-10 w-full rounded-lg border border-line bg-black/20 px-3 text-[14px] outline-none focus:border-accent/60"
            />
            <label className="mb-1 block text-[11px] text-faint" htmlFor="snap-password">
              Password
            </label>
            <input
              id="snap-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
              className="h-10 w-full rounded-lg border border-line bg-black/20 px-3 text-[14px] outline-none focus:border-accent/60"
            />
            {authError && <p className="mt-3 text-[12px] text-accent">{authError}</p>}
            <button
              type="submit"
              disabled={authBusy}
              className="mt-4 h-10 w-full rounded-lg bg-accent text-[13px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {authBusy ? 'Please wait…' : authMode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'signin' ? 'signup' : 'signin')
                setAuthError('')
              }}
              className="mt-3 w-full text-center text-[12px] text-muted underline underline-offset-2 hover:text-fg"
            >
              {authMode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
            </button>
          </form>
        </div>
      )}
      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
