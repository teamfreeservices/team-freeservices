import { Check, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { cx } from '../lib/cx'

export type MenuEntry = {
  label: string
  icon?: ReactNode
  danger?: boolean
  onSelect?: () => void
  // Entries with children open an inline list below the item.
  children?: { label: string; active?: boolean; onSelect: () => void }[]
}

type ContextMenuProps = {
  x: number
  y: number
  entries: MenuEntry[]
  onClose: () => void
}

// Dark custom right-click menu. It stays inside the viewport.
export function ContextMenu({ x, y, entries, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  const [openSub, setOpenSub] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pad = 8
    const left = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad))
    const top = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad))
    setPos({ left, top })
  }, [x, y, entries.length])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div
        className="fixed inset-0 z-[60]"
        onPointerDown={onClose}
        onContextMenu={(event) => {
          event.preventDefault()
          onClose()
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        style={{ left: pos.left, top: pos.top }}
        className="fixed z-[70] min-w-[200px] max-w-[260px] rounded-[14px] border border-line-strong bg-surface p-1.5 shadow-2xl"
      >
        {entries.map((entry, index) => {
          const hasChildren = Boolean(entry.children && entry.children.length > 0)
          const subOpen = openSub === index
          return (
            <div key={`${entry.label}-${index}`}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (hasChildren) {
                    setOpenSub(subOpen ? null : index)
                    return
                  }
                  onClose()
                  entry.onSelect?.()
                }}
                className={cx(
                  'flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors',
                  entry.danger
                    ? 'text-red-400 hover:bg-red-500/10 hover:text-red-300'
                    : 'text-muted hover:bg-white/[0.06] hover:text-fg',
                )}
              >
                {entry.icon && <span className="grid size-4 shrink-0 place-items-center">{entry.icon}</span>}
                <span className="flex-1 truncate">{entry.label}</span>
                {hasChildren && (
                  <ChevronRight className={cx('size-3.5 shrink-0 transition-transform', subOpen && 'rotate-90')} />
                )}
              </button>
              {hasChildren && subOpen && (
                <div className="mb-1 ml-4 mt-0.5 max-h-56 space-y-0.5 overflow-y-auto border-l border-line pl-1.5">
                  {entry.children!.map((child) => (
                    <button
                      key={child.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onClose()
                        child.onSelect()
                      }}
                      className={cx(
                        'flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12px] transition-colors',
                        child.active ? 'text-fg' : 'text-muted hover:bg-white/[0.06] hover:text-fg',
                      )}
                    >
                      <span className="w-3.5 shrink-0">{child.active && <Check className="size-3.5 text-accent" />}</span>
                      <span className="truncate">{child.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
