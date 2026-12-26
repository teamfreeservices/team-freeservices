import { Cloud, CloudOff } from 'lucide-react'
import { useState } from 'react'

import { AccountPanel, statusLabel } from '../components/AccountPanel'
import { Logo } from '../components/Logo'
import { useHub } from '../lib/hubStore'
import { emailToUsername } from '../lib/supabase'

export function Nav() {
  const { status, userEmail, configured } = useHub()
  const [open, setOpen] = useState(false)
  const signedIn = Boolean(userEmail)
  const label = statusLabel(status, signedIn, configured)
  const synced = signedIn && status === 'synced'
  const displayName = userEmail ? emailToUsername(userEmail) : 'Guest'

  return (
    <header className="relative z-10 flex justify-center px-4 pt-3 sm:px-6">
      <div className="flex h-12 w-full max-w-[1600px] items-center justify-between gap-3">
        <Logo label={displayName} />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            title={userEmail ? emailToUsername(userEmail) : 'Sign in to sync'}
            className="depth relative inline-flex h-9 shrink-0 items-center gap-2 rounded-[12px] bg-white/[0.04] px-3 text-[12px] font-medium text-muted transition-colors hover:bg-white/[0.08] hover:text-fg"
          >
            {synced ? <Cloud className="size-4 text-accent" /> : <CloudOff className="size-4" />}
            <span>{label}</span>
            {synced && <span aria-hidden className="size-1.5 rounded-full bg-emerald-400" />}
          </button>
        </div>
      </div>
      {open && <AccountPanel onClose={() => setOpen(false)} />}
    </header>
  )
}
