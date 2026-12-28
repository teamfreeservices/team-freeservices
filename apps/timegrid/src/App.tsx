import { Check, Pause, Play, Plus, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  emailToUsername,
  legacyUsernameToEmail,
  supabase,
  usernameToEmail,
  validateUsername,
} from './lib/supabase'

type TimerMode = 'focus' | 'break'
type SyncStatus = 'local' | 'syncing' | 'synced' | 'error'

type Todo = { id: string; text: string; done: boolean; date: string; updatedAt: number }

// Synced document: timer settings, todos and daily focus counts.
type Doc = {
  focusMin: number
  breakMin: number
  todos: Todo[]
  stats: Record<string, number>
  updatedAt: number
}

type TimerRuntime = { mode: TimerMode; remaining: number; endsAt: number | null }

const DOC_KEY = 'timegrid.doc.v1'
const TIMER_KEY = 'timegrid.timer.v1'

const FOCUS_PRESETS = [25, 50]
const BREAK_PRESETS = [5, 10]

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function todayKey(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function normalizeDoc(input: unknown): Doc {
  const fallback: Doc = { focusMin: 25, breakMin: 5, todos: [], stats: {}, updatedAt: 0 }
  if (!input || typeof input !== 'object') return fallback
  const raw = input as Record<string, unknown>
  const clampMin = (value: unknown, fallbackValue: number): number => {
    const num = Number(value)
    if (!Number.isFinite(num)) return fallbackValue
    return Math.min(180, Math.max(1, Math.round(num)))
  }
  const todos: Todo[] = []
  if (Array.isArray(raw.todos)) {
    for (const item of raw.todos) {
      if (!item || typeof item !== 'object') continue
      const t = item as Record<string, unknown>
      if (typeof t.id !== 'string' || typeof t.text !== 'string' || typeof t.date !== 'string') continue
      todos.push({
        id: t.id.slice(0, 80),
        text: t.text.slice(0, 500),
        done: t.done === true,
        date: t.date.slice(0, 10),
        updatedAt: Number.isFinite(t.updatedAt) ? Number(t.updatedAt) : Date.now(),
      })
    }
  }
  const stats: Record<string, number> = {}
  if (raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats)) {
    for (const [key, value] of Object.entries(raw.stats as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        stats[key] = Math.floor(value)
      }
    }
  }
  return {
    focusMin: clampMin(raw.focusMin, 25),
    breakMin: clampMin(raw.breakMin, 5),
    todos,
    stats,
    updatedAt: Number.isFinite(raw.updatedAt) ? Number(raw.updatedAt) : 0,
  }
}

function loadDoc(): Doc {
  try {
    const raw = localStorage.getItem(DOC_KEY)
    if (raw) return normalizeDoc(JSON.parse(raw))
  } catch {
    // Broken storage falls back to defaults.
  }
  return normalizeDoc(null)
}

function saveDoc(doc: Doc) {
  try {
    localStorage.setItem(DOC_KEY, JSON.stringify(doc))
  } catch {
    // Storage may be blocked; keep working in memory.
  }
}

function loadTimer(doc: Doc): TimerRuntime {
  const defaults: TimerRuntime = { mode: 'focus', remaining: doc.focusMin * 60, endsAt: null }
  try {
    const raw = localStorage.getItem(TIMER_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<TimerRuntime>
    const mode: TimerMode = parsed.mode === 'break' ? 'break' : 'focus'
    const total = (mode === 'focus' ? doc.focusMin : doc.breakMin) * 60
    if (typeof parsed.endsAt === 'number' && parsed.endsAt > Date.now()) {
      return { mode, remaining: total, endsAt: parsed.endsAt }
    }
    if (typeof parsed.remaining === 'number' && Number.isFinite(parsed.remaining)) {
      return { mode, remaining: Math.min(total, Math.max(0, Math.round(parsed.remaining))), endsAt: null }
    }
  } catch {
    // Ignore bad timer data.
  }
  return defaults
}

function saveTimer(timer: TimerRuntime) {
  try {
    localStorage.setItem(TIMER_KEY, JSON.stringify(timer))
  } catch {
    // Ignore blocked storage.
  }
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function formatToday(): string {
  return new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function playBeep() {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const ctx = new Ctor()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 880
    gain.gain.value = 0.07
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.35)
    window.setTimeout(() => void ctx.close().catch(() => {}), 700)
  } catch {
    // Audio can be blocked by the browser; the visual "Done" state still shows.
  }
}

export default function App() {
  const [doc, setDoc] = useState<Doc>(loadDoc)
  const docRef = useRef(doc)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  const [status, setStatus] = useState<SyncStatus>('local')
  const syncTimer = useRef<number | null>(null)

  const [mode, setMode] = useState<TimerMode>(() => loadTimer(loadDoc()).mode)
  const [remaining, setRemaining] = useState<number>(() => loadTimer(loadDoc()).remaining)
  const [running, setRunning] = useState<boolean>(() => loadTimer(loadDoc()).endsAt !== null)
  const endsAtRef = useRef<number | null>(loadTimer(loadDoc()).endsAt)
  const modeRef = useRef<TimerMode>(mode)
  modeRef.current = mode

  const [draft, setDraft] = useState('')

  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  const commitDoc = useCallback((next: Doc, touch = true) => {
    const stamped = touch ? { ...next, updatedAt: Date.now() } : next
    docRef.current = stamped
    setDoc(stamped)
    saveDoc(stamped)
    return stamped
  }, [])

  const total = (mode === 'focus' ? doc.focusMin : doc.breakMin) * 60
  const today = todayKey()
  const todayTodos = useMemo(() => doc.todos.filter((todo) => todo.date === today), [doc.todos, today])
  const doneCount = todayTodos.filter((todo) => todo.done).length
  const focusCount = doc.stats[today] ?? 0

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
        const { data: row, error: readError } = await client
          .from('timegrid_state')
          .select('data, updated_at')
          .eq('user_id', userId)
          .maybeSingle()
        if (readError) throw readError
        if (tokenRef.current !== token) return
        const remote = row ? { data: row.data as unknown, updatedAt: Number(row.updated_at) } : null
        if (remote && remote.updatedAt > docRef.current.updatedAt) {
          const merged = normalizeDoc({ ...(remote.data as object), updatedAt: remote.updatedAt })
          docRef.current = merged
          setDoc(merged)
          saveDoc(merged)
        } else {
          const current = docRef.current
          const { error: writeError } = await client.from('timegrid_state').upsert(
            {
              user_id: userId,
              data: {
                focusMin: current.focusMin,
                breakMin: current.breakMin,
                todos: current.todos,
                stats: current.stats,
              },
              updated_at: current.updatedAt,
            },
            { onConflict: 'user_id' },
          )
          if (writeError) throw writeError
        }
        setStatus('synced')
      } catch {
        if (tokenRef.current === token) setStatus('error')
      }
    },
    [],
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
      applySession(data.session?.access_token ?? null, data.session?.user.email ?? null)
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
      const nameProblem = validateUsername(username)
      if (nameProblem) throw new Error(nameProblem)
      if (authMode === 'signup') {
        if (password.length < 6) throw new Error('Use at least 6 characters for the password.')
        const { data, error } = await client.auth.signUp({
          email: usernameToEmail(username),
          password,
        })
        if (error) throw new Error(error.message)
        if (!data.session) throw new Error('Account made, but sign in did not finish. Try signing in.')
      } else {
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

  // ---- timer ----

  const incrementFocus = useCallback(() => {
    const current = docRef.current
    const key = todayKey()
    commitDoc({
      ...current,
      stats: { ...current.stats, [key]: (current.stats[key] ?? 0) + 1 },
    })
    scheduleSync()
  }, [commitDoc, scheduleSync])

  useEffect(() => {
    if (!running) return
    const tick = () => {
      const endsAt = endsAtRef.current
      if (!endsAt) return
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setRemaining(left)
      const currentMode = modeRef.current
      saveTimer({ mode: currentMode, remaining: left, endsAt })
      if (left <= 0) {
        endsAtRef.current = null
        setRunning(false)
        saveTimer({ mode: currentMode, remaining: 0, endsAt: null })
        playBeep()
        if (currentMode === 'focus') incrementFocus()
      }
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [running, incrementFocus])

  const selectPreset = (nextMode: TimerMode, minutes: number) => {
    if (syncTimer.current) window.clearTimeout(syncTimer.current)
    const nextDoc: Doc =
      nextMode === 'focus' ? { ...doc, focusMin: minutes } : { ...doc, breakMin: minutes }
    commitDoc(nextDoc)
    scheduleSync()
    const nextTotal = minutes * 60
    endsAtRef.current = null
    setRunning(false)
    setMode(nextMode)
    modeRef.current = nextMode
    setRemaining(nextTotal)
    saveTimer({ mode: nextMode, remaining: nextTotal, endsAt: null })
  }

  const toggleRun = () => {
    if (running) {
      const endsAt = endsAtRef.current
      const left = endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : remaining
      endsAtRef.current = null
      setRunning(false)
      setRemaining(left)
      saveTimer({ mode, remaining: left, endsAt: null })
      return
    }
    const startFrom = remaining > 0 ? remaining : total
    const endsAt = Date.now() + startFrom * 1000
    endsAtRef.current = endsAt
    setRemaining(startFrom)
    setRunning(true)
    saveTimer({ mode, remaining: startFrom, endsAt })
  }

  const resetTimer = () => {
    endsAtRef.current = null
    setRunning(false)
    setRemaining(total)
    saveTimer({ mode, remaining: total, endsAt: null })
  }

  // ---- todos ----

  const addTodo = (event: React.FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    const todo: Todo = { id: makeId(), text: text.slice(0, 500), done: false, date: today, updatedAt: Date.now() }
    commitDoc({ ...doc, todos: [...doc.todos, todo] })
    setDraft('')
    scheduleSync()
  }

  const toggleTodo = (id: string) => {
    commitDoc({
      ...doc,
      todos: doc.todos.map((todo) =>
        todo.id === id ? { ...todo, done: !todo.done, updatedAt: Date.now() } : todo,
      ),
    })
    scheduleSync()
  }

  const removeTodo = (id: string) => {
    commitDoc({ ...doc, todos: doc.todos.filter((todo) => todo.id !== id) })
    scheduleSync()
  }

  const progress = total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 0
  const finished = remaining <= 0 && !running
  const usernameLabel = emailToUsername(userEmail)
  const statusText =
    status === 'synced' ? 'Synced' : status === 'syncing' ? 'Syncing…' : status === 'error' ? 'Sync error' : 'Local only'

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent text-[13px] font-bold text-bg">T</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">TimeGrid</span>
        </div>
        <div className="flex items-center gap-2">
          {userEmail ? (
            <>
              <span className="hidden text-[12px] text-muted sm:inline" title={statusText}>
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
            </>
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

      <main className="mx-auto grid w-full max-w-5xl content-start gap-4 px-4 py-6 sm:px-6 md:grid-cols-[1.1fr_0.9fr]">
        {/* Timer */}
        <section className="flex flex-col rounded-3xl border border-line bg-panel p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Timer</span>
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                mode === 'focus' ? 'bg-accent/15 text-accent' : 'bg-white/[0.08] text-muted'
              }`}
            >
              {mode === 'focus' ? 'Focus' : 'Break'}
            </span>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center py-8">
            <div
              className={`font-mono text-[64px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[80px] ${
                finished ? 'text-faint' : 'text-fg'
              }`}
              aria-live="off"
            >
              {formatClock(remaining)}
            </div>
            <div className="mt-6 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <p className="mt-3 text-[12px] text-faint">
              {finished
                ? mode === 'focus'
                  ? 'Focus session done. Take a break.'
                  : 'Break done. Ready to focus?'
                : running
                  ? mode === 'focus'
                    ? 'Focusing…'
                    : 'On a break…'
                  : `${mode === 'focus' ? doc.focusMin : doc.breakMin} min ${mode}`}
            </p>
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleRun}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                {running ? <Pause className="size-4" /> : <Play className="size-4" />}
                {running ? 'Pause' : remaining > 0 && remaining < total ? 'Resume' : 'Start'}
              </button>
              <button
                type="button"
                onClick={resetTimer}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
              >
                <RotateCcw className="size-4" />
                Reset
              </button>
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {FOCUS_PRESETS.map((minutes) => (
                <button
                  key={`focus-${minutes}`}
                  type="button"
                  onClick={() => selectPreset('focus', minutes)}
                  className={`h-8 rounded-lg px-3 text-[12px] font-medium transition-colors ${
                    mode === 'focus' && doc.focusMin === minutes
                      ? 'bg-white/[0.12] text-fg'
                      : 'border border-line text-muted hover:text-fg'
                  }`}
                >
                  Focus {minutes}m
                </button>
              ))}
              {BREAK_PRESETS.map((minutes) => (
                <button
                  key={`break-${minutes}`}
                  type="button"
                  onClick={() => selectPreset('break', minutes)}
                  className={`h-8 rounded-lg px-3 text-[12px] font-medium transition-colors ${
                    mode === 'break' && doc.breakMin === minutes
                      ? 'bg-white/[0.12] text-fg'
                      : 'border border-line text-muted hover:text-fg'
                  }`}
                >
                  Break {minutes}m
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-[11px] text-faint">
              Focus sessions today: {focusCount}
            </p>
          </div>
        </section>

        {/* Todos */}
        <section className="flex flex-col rounded-3xl border border-line bg-panel p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Today</span>
            <span className="text-[12px] text-muted">{formatToday()}</span>
          </div>

          <form onSubmit={addTodo} className="mt-5 flex gap-2">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Add a task…"
              maxLength={500}
              aria-label="New task"
              className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-black/25 px-3 text-[14px] outline-none placeholder:text-faint focus:border-accent/60"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-fg px-3.5 text-[13px] font-medium text-bg transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              <Plus className="size-4" />
              Add
            </button>
          </form>

          <div className="mt-4 min-h-0 flex-1">
            {todayTodos.length === 0 ? (
              <div className="grid place-items-center rounded-2xl border border-dashed border-line px-4 py-10 text-center text-[12px] text-faint">
                No tasks for today. Add one above.
              </div>
            ) : (
              <>
                <ul>
                  {todayTodos.map((todo) => (
                    <li key={todo.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={todo.done}
                        aria-label={todo.done ? 'Mark as not done' : 'Mark as done'}
                        onClick={() => toggleTodo(todo.id)}
                        className={`grid size-5 shrink-0 place-items-center rounded-md border transition-colors ${
                          todo.done
                            ? 'border-accent bg-accent text-bg'
                            : 'border-line-strong text-transparent hover:border-accent/60'
                        }`}
                      >
                        <Check className="size-3.5" strokeWidth={3} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleTodo(todo.id)}
                        className={`min-w-0 flex-1 break-words text-left text-[14px] leading-6 ${
                          todo.done ? 'text-faint line-through' : 'text-fg'
                        }`}
                      >
                        {todo.text}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTodo(todo.id)}
                        aria-label="Delete task"
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-white/[0.06] hover:text-fg"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-faint">
                  {doneCount} of {todayTodos.length} done
                </p>
              </>
            )}
          </div>
          <p className="mt-4 border-t border-line pt-3 text-[11px] text-faint">
            {statusText}
            {status === 'local' ? ' · sign in to sync across devices' : ''}
          </p>
        </section>
      </main>

      {authOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeAuth()
          }}
        >
          <form onSubmit={submitAuth} className="w-full max-w-sm rounded-2xl border border-line bg-panel p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
                {authMode === 'signin' ? 'Sign in' : 'Create account'}
              </h2>
              <button type="button" onClick={closeAuth} className="rounded-md px-2 py-1 text-[12px] text-muted hover:text-fg">
                Close
              </button>
            </div>
            <p className="mb-4 text-[12px] leading-5 text-muted">
              Use the same account as OneDeck and SnapNote. Timer and tasks save on this device right away and sync
              after sign in.
            </p>
            <label className="mb-1 block text-[11px] text-faint" htmlFor="tg-username">
              Username
            </label>
            <input
              id="tg-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              className="mb-3 h-10 w-full rounded-lg border border-line bg-black/20 px-3 text-[14px] outline-none focus:border-accent/60"
            />
            <label className="mb-1 block text-[11px] text-faint" htmlFor="tg-password">
              Password
            </label>
            <input
              id="tg-password"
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
