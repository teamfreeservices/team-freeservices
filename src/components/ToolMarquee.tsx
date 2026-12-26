import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'

import type { Tool } from '../lib/hubData'
import { ToolIcon } from './ToolIcon'

// Scroll speed in pixels per second.
const SPEED = 30
// Duration of a manual button scroll in milliseconds.
const TWEEN_MS = 450

function mod(value: number, m: number) {
  return ((value % m) + m) % m
}

function MarqueeItem({
  tool,
  newTab,
  tabbable,
  onContextMenu,
  onToolOpen,
}: {
  tool: Tool
  newTab: boolean
  tabbable: boolean
  onContextMenu: (tool: Tool, event: React.MouseEvent) => void
  onToolOpen: (tool: Tool) => void
}) {
  return (
    <a
      data-marquee-item
      href={tool.href}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noreferrer' : undefined}
      tabIndex={tabbable ? undefined : -1}
      onClick={() => onToolOpen(tool)}
      onContextMenu={(event) => onContextMenu(tool, event)}
      className="flex h-16 w-44 shrink-0 items-center gap-3 rounded-[16px] bg-surface px-4 transition-colors hover:bg-surface-2"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-gradient-to-br from-surface-2 to-raised text-accent">
        <ToolIcon tool={tool} className="size-5" />
      </span>
      <span className="min-w-0 truncate text-[14px] font-medium text-fg">{tool.name}</span>
    </a>
  )
}

type ToolMarqueeProps = {
  label: string
  items: Tool[]
  direction: 'left' | 'right'
  newTab: boolean
  onToolContextMenu: (tool: Tool, event: React.MouseEvent) => void
  onToolOpen: (tool: Tool) => void
}

// Infinite marquee driven by scrollLeft and requestAnimationFrame.
// The list is rendered twice; a wrap at one copy width makes the loop seamless.
export function ToolMarquee({ label, items, direction, newTab, onToolContextMenu, onToolOpen }: ToolMarqueeProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const posRef = useRef(0)
  const pausedRef = useRef(false)
  const draggingRef = useRef(false)
  const tweenRef = useRef<{ from: number; to: number; start: number; duration: number } | null>(null)
  const dirRef = useRef(direction)
  dirRef.current = direction

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    let raf = 0
    let last = performance.now()

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const period = el.scrollWidth / 2
      if (period > 0) {
        const tween = tweenRef.current
        if (tween) {
          const progress = Math.min((now - tween.start) / tween.duration, 1)
          const eased = 1 - Math.pow(1 - progress, 3)
          posRef.current = tween.from + (tween.to - tween.from) * eased
          if (progress >= 1) tweenRef.current = null
        } else if (!pausedRef.current && !draggingRef.current) {
          posRef.current += (dirRef.current === 'left' ? 1 : -1) * SPEED * dt
        }
        el.scrollLeft = mod(posRef.current, period)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  // When the user scrolls by hand (hover paused or touch drag), keep our
  // position in sync so the auto flow continues from where the user left off.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const sync = () => {
      if (tweenRef.current) return
      if (!pausedRef.current && !draggingRef.current) return
      posRef.current = el.scrollLeft
    }
    const down = () => {
      draggingRef.current = true
    }
    const up = () => {
      draggingRef.current = false
    }
    el.addEventListener('scroll', sync, { passive: true })
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchend', up)
    return () => {
      el.removeEventListener('scroll', sync)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      el.removeEventListener('touchstart', down)
      el.removeEventListener('touchend', up)
    }
  }, [])

  // Move by the number of cards that fit in the visible width right now.
  const step = (sign: 1 | -1) => {
    const el = scrollerRef.current
    if (!el) return
    const period = el.scrollWidth / 2
    if (period <= 0) return
    const cards = el.querySelectorAll<HTMLElement>('[data-marquee-item]')
    const first = cards[0]
    if (!first) return
    const pitch = cards.length > 1 ? cards[1].offsetLeft - first.offsetLeft : first.offsetWidth
    const visible = Math.max(1, Math.round(el.clientWidth / pitch))
    const distance = visible * pitch
    const from = mod(tweenRef.current ? posRef.current : mod(posRef.current, period), period)
    posRef.current = from
    tweenRef.current = { from, to: from + sign * distance, start: performance.now(), duration: TWEEN_MS }
  }

  if (items.length === 0) return null

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between px-0.5">
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">{label}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Scroll ${label} left`}
          onClick={() => step(-1)}
          className="depth relative grid size-11 shrink-0 place-items-center rounded-[12px] bg-white/[0.04] text-muted transition-colors hover:bg-white/[0.08] hover:text-fg"
        >
          <ChevronLeft className="size-4" />
        </button>
        <div
          ref={scrollerRef}
          onMouseEnter={() => {
            pausedRef.current = true
          }}
          onMouseLeave={() => {
            pausedRef.current = false
          }}
          className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 gap-3 pr-3" aria-hidden={copy === 1 ? true : undefined}>
              {items.map((tool) => (
                <MarqueeItem
                  key={`${copy}-${tool.id}`}
                  tool={tool}
                  newTab={newTab}
                  tabbable={copy === 0}
                  onContextMenu={onToolContextMenu}
                  onToolOpen={onToolOpen}
                />
              ))}
            </div>
          ))}
        </div>
        <button
          type="button"
          aria-label={`Scroll ${label} right`}
          onClick={() => step(1)}
          className="depth relative grid size-11 shrink-0 place-items-center rounded-[12px] bg-white/[0.04] text-muted transition-colors hover:bg-white/[0.08] hover:text-fg"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
