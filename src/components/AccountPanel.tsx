import { Cloud, LogIn, LogOut, RotateCcw } from 'lucide-react'
import { useState } from 'react'

import { cx } from '../lib/cx'
import { useHub, type SyncStatus } from '../lib/hubStore'
import { emailToUsername, validateUsername } from '../lib/supabase'
import { Modal } from './HubModals'

const inputClass =
  'h-11 w-full rounded-[12px] border border-line bg-bg/60 px-3 text-[14px] text-fg outline-none transition-colors placeholder:text-faint focus:border-accent/60'
const primaryButton =
  'inline-flex h-10 w-full items-center justify-center gap-2 rounded-[12px] bg-fg px-4 text-[13px] font-medium text-bg transition-opacity hover:opacity-90 disabled:opacity-50'
const secondaryButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-[12px] bg-white/[0.06] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-white/[0.1]'

export function statusLabel(status: SyncStatus, signedIn: boolean, configured: boolean): string {
  if (!configured || !signedIn) return 'Local only'
  if (status === 'synced') return 'Synced'
  if (status === 'error') return 'Sync error'
  if (status === 'conflict') return 'Check sync'
  return 'Syncing…'
}

export function AccountPanel({ onClose }: { onClose: () => void }) {
  const { configured, status, userEmail, signUp, signIn, signOut, resetDefaults } = useHub()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next)
    setError(null)
    setMessage(null)
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    const nameProblem = validateUsername(username)
    if (nameProblem) {
      setError(nameProblem)
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Use at least 6 characters for the password.')
      return
    }
    setBusy(true)
    const problem = mode === 'signup' ? await signUp(username, password) : await signIn(username, password)
    setBusy(false)
    if (problem) {
      if (mode === 'signin' && /invalid login/i.test(problem)) setError('Wrong username or password.')
      else setError(problem)
      return
    }
    setPassword('')
  }

  return (
    <Modal title="Account & sync" onClose={onClose}>
      {!configured ? (
        <div className="space-y-2 text-[13px] leading-relaxed text-muted">
          <p>Cloud sync is off. This hub saves changes only in this browser.</p>
          <p>
            Add <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px] text-fg">SUPABASE_URL</code> and{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px] text-fg">SUPABASE_ANON_KEY</code> to the
            project secrets, then restart the app.
          </p>
        </div>
      ) : userEmail ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-[14px] bg-white/[0.04] px-3.5 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-white/[0.06] text-accent">
              <Cloud className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-fg">{emailToUsername(userEmail)}</span>
              <span className="block text-[12px] text-muted">{statusLabel(status, true, configured)}</span>
            </span>
          </div>
          {status === 'error' && (
            <p className="text-[12px] text-red-400">
              Last save failed. Check your network, then edit again to retry.
            </p>
          )}
          <button type="button" onClick={() => void signOut()} className={secondaryButton}>
            <LogOut className="size-4" />
            Sign out
          </button>
          <p className="text-[12px] leading-relaxed text-faint">
            Changes save to this browser and to the cloud automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-[12px] bg-white/[0.04] p-1">
            {(
              [
                ['signin', 'Sign in'],
                ['signup', 'Create account'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => switchMode(value)}
                aria-pressed={mode === value}
                className={cx(
                  'h-9 rounded-[9px] text-[13px] font-medium transition-colors',
                  mode === value ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[12px] leading-relaxed text-muted">
            {mode === 'signup'
              ? 'Make an account with a username and password. No email is needed.'
              : 'Sign in to load your tabs and tools on any device.'}
          </p>
          <form onSubmit={submit} className="space-y-2.5">
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted">Username</span>
              <input
                id="account-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="yourname"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted">Password</span>
              <input
                id="account-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                className={inputClass}
              />
            </label>
            {mode === 'signup' && (
              <p className="text-[11px] text-faint">Username: 2-24 characters, Korean or English letters, numbers, . _ -</p>
            )}
            {error && <p className="text-[12px] text-red-400">{error}</p>}
            {message && <p className="text-[12px] text-emerald-400">{message}</p>}
            <button type="submit" disabled={busy} className={primaryButton}>
              <LogIn className="size-4" />
              {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          </form>
        </div>
      )}

      <div className="mt-6 border-t border-line pt-5">
        <p className="text-[13px] font-medium text-fg">Reset to default</p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          Put back the built-in tabs, tools and favorites. Your custom tabs and tools are removed.
        </p>
        {confirmReset ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetDefaults()
                setConfirmReset(false)
                setMessage('Hub reset to defaults.')
              }}
              className="inline-flex h-10 items-center justify-center rounded-[12px] bg-red-500/15 px-4 text-[13px] font-medium text-red-300 transition-colors hover:bg-red-500/25"
            >
              Yes, reset
            </button>
            <button type="button" onClick={() => setConfirmReset(false)} className={secondaryButton}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmReset(true)} className={secondaryButton + ' mt-3'}>
            <RotateCcw className="size-4" />
            Reset to Default
          </button>
        )}
      </div>
    </Modal>
  )
}
