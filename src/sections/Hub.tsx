import { ArrowRightLeft, ArrowUpRight, Pencil, Pin, Plus, Search, Star, Trash2, X } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { Aurora } from '../components/Aurora'
import { Container } from '../components/Container'
import { ContextMenu, type MenuEntry } from '../components/ContextMenu'
import { CategoryModal, ConfirmModal, ShortcutOverlay, ToolModal } from '../components/HubModals'
import { ToolIcon } from '../components/ToolIcon'
import { ToolMarquee } from '../components/ToolMarquee'
import { hub } from '../content'
import { cx } from '../lib/cx'
import { FAVORITES_TAB, FIXED_TAB, parseToolQuery, PROTECTED_TABS, type Tool } from '../lib/hubData'
import { useHub } from '../lib/hubStore'

const ease = [0.22, 1, 0.36, 1] as const

type SearchMode = 'tools' | 'google'

type MenuState = { x: number; y: number; tool?: Tool; category?: string }

function isProtectedTab(name: string) {
  return PROTECTED_TABS.includes(name.toUpperCase())
}

const LAST_USED_KEY = 'hub:last-tool'

function readLastUsed(): string | null {
  try {
    return localStorage.getItem(LAST_USED_KEY)
  } catch {
    return null
  }
}

function ToolCard({
  tool,
  newTab,
  onContextMenu,
  onOpen,
}: {
  tool: Tool
  newTab: boolean
  onContextMenu: (tool: Tool, event: React.MouseEvent) => void
  onOpen: (tool: Tool) => void
}) {
  return (
    <a
      href={tool.href}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noreferrer' : undefined}
      onClick={() => onOpen(tool)}
      onContextMenu={(event) => onContextMenu(tool, event)}
      className="depth group relative flex h-full items-start gap-4 rounded-card-sm bg-surface p-5 transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-surface-2 hover:[--depth-edge:rgb(226_232_240/0.22)]"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-surface-2 to-raised text-accent">
        <ToolIcon tool={tool} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-[15px] font-medium text-fg">{tool.name}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            {tool.favorite && <Star className="size-3.5 fill-accent text-accent" />}
            <ArrowUpRight className="size-4 text-faint transition-colors group-hover:text-accent" />
          </span>
        </span>
        <span className="mt-1 line-clamp-2 block text-[13px] leading-relaxed text-muted">{tool.description}</span>
        <span className="mt-3 inline-flex h-6 items-center rounded-full bg-white/[0.05] px-2.5 text-[11px] text-faint">
          {tool.category}
        </span>
      </span>
    </a>
  )
}

// Compact square card for the ALL tab: no description.
function ToolTile({
  tool,
  newTab,
  onContextMenu,
  onOpen,
}: {
  tool: Tool
  newTab: boolean
  onContextMenu: (tool: Tool, event: React.MouseEvent) => void
  onOpen: (tool: Tool) => void
}) {
  return (
    <a
      href={tool.href}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noreferrer' : undefined}
      title={tool.description}
      onClick={() => onOpen(tool)}
      onContextMenu={(event) => onContextMenu(tool, event)}
      className="depth group relative flex aspect-square flex-col items-center justify-center gap-2.5 rounded-card-sm bg-surface p-3 text-center transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-surface-2 hover:[--depth-edge:rgb(226_232_240/0.22)]"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-surface-2 to-raised text-accent">
        <ToolIcon tool={tool} />
      </span>
      <span className="flex w-full items-center justify-center gap-1 px-1">
        <span className="truncate text-[13px] font-medium text-fg">{tool.name}</span>
        {tool.favorite && <Star className="size-3 shrink-0 fill-accent text-accent" />}
      </span>
      <span className="text-[10px] uppercase tracking-[0.12em] text-faint">{tool.category}</span>
    </a>
  )
}

function isTypingTarget(el: Element | null) {
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  )
}

export function Hub() {
  const {
    data,
    tabs,
    addTool,
    updateTool,
    deleteTool,
    toggleFavorite,
    moveTool,
    addCategory,
    renameCategory,
    deleteCategory,
    visitCategory,
    togglePinTab,
  } = useHub()

  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [category, setCategory] = useState('MAIN')
  const [mode, setMode] = useState<SearchMode>('google')
  const [newTab, setNewTab] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const [menu, setMenu] = useState<MenuState | null>(null)
  const [toolModal, setToolModal] = useState<{ tool: Tool | null } | null>(null)
  const [categoryModal, setCategoryModal] = useState<{ from: string | null } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<{ category: string; count: number } | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const lastUsedRef = useRef<string | null>(readLastUsed())

  // A deleted or renamed tab falls back to ALL.
  const activeCategory = tabs.includes(category) ? category : 'ALL'
  const activeRef = useRef(activeCategory)
  useEffect(() => {
    activeRef.current = activeCategory
  }, [activeCategory])

  const favorites = useMemo(() => data.tools.filter((tool) => tool.favorite), [data.tools])

  // Pinned tabs come first, in their original tab order.
  const orderedTabs = useMemo(() => {
    const pinned = data.pinnedTabs
    return [...tabs.filter((item) => pinned.includes(item)), ...tabs.filter((item) => !pinned.includes(item))]
  }, [tabs, data.pinnedTabs])

  const filtered = useMemo(() => {
    // Google mode leaves the tool grid as it is.
    const q = mode === 'google' ? '' : term.toLowerCase()
    return data.tools.filter((tool) => {
      if (activeCategory === FAVORITES_TAB) {
        if (!tool.favorite) return false
      } else if (activeCategory !== 'ALL' && tool.category !== activeCategory) {
        return false
      }
      if (!q) return true
      // Match the tool name only.
      return tool.name.toLowerCase().includes(q)
    })
  }, [data.tools, term, activeCategory, mode])

  // A leading "/" is a common typo for the "\" tab prefix. Show a fix hint only
  // when the query finds nothing and the fixed query would match a real tab.
  const slashHint = useMemo(() => {
    if (mode !== 'tools' || filtered.length > 0 || !query.startsWith('/') || query.length < 2) return null
    const prefixTabs = tabs.filter((item) => item !== 'MAIN')
    const fixed = `\\${query.slice(1)}`
    const candidate = parseToolQuery(fixed, prefixTabs, data.visits)
    if (!candidate.viaPrefix || !prefixTabs.includes(candidate.category)) return null
    return { fixed, category: candidate.category }
  }, [mode, filtered.length, query, tabs, data.visits])

  const rememberHref = (href: string) => {
    lastUsedRef.current = href
    try {
      localStorage.setItem(LAST_USED_KEY, href)
    } catch {
      // Storage can be blocked; keep the value in memory.
    }
  }

  // targetNewTab overrides the new tab toggle, for Shift+Enter.
  const openTool = (href: string, targetNewTab = newTab) => {
    rememberHref(href)
    if (targetNewTab) window.open(href, '_blank', 'noreferrer')
    else window.location.href = href
  }

  const selectCategory = (next: string, count = false) => {
    activeRef.current = next
    setCategory(next)
    if (count) visitCategory(next)
  }

  // Apply the Tools-mode query rules: plain text searches ALL, a leading
  // \ or ₩ switches to the matching tab and filters inside it.
  const applyToolQuery = (value: string, countPrefixVisit = true) => {
    const prefixTabs = tabs.filter((item) => item !== 'MAIN')
    const parsed = parseToolQuery(value, prefixTabs, data.visits)
    setTerm(parsed.term)
    if (parsed.category !== activeRef.current) {
      activeRef.current = parsed.category
      setCategory(parsed.category)
      if (parsed.viaPrefix && countPrefixVisit) visitCategory(parsed.category)
    }
  }

  const acceptSlashHint = () => {
    if (!slashHint) return
    setQuery(slashHint.fixed)
    applyToolQuery(slashHint.fixed)
    inputRef.current?.focus()
  }

  const onQueryChange = (value: string) => {
    setQuery(value)
    if (mode === 'tools') applyToolQuery(value)
  }

  const switchMode = (next: SearchMode) => {
    setMode(next)
    if (next === 'tools') applyToolQuery(query, false)
    inputRef.current?.focus()
    inputRef.current?.select()
  }

  const openToolMenu = (tool: Tool, event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setMenu({ x: event.clientX, y: event.clientY, tool })
  }

  const openCategoryMenu = (name: string, event: React.MouseEvent) => {
    if (isProtectedTab(name)) return
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, category: name })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = document.activeElement
      const typing = isTypingTarget(el)
      const mod = event.metaKey || event.ctrlKey
      if (shortcutsOpen) {
        // 0 closes the sheet. Esc is handled by the overlay itself.
        if (!typing && event.key === '0' && !mod && !event.altKey && !event.shiftKey) {
          event.preventDefault()
          setShortcutsOpen(false)
        }
        return
      }
      if (toolModal || categoryModal || confirmDelete || menu) return
      if ((event.key === '/' && !typing) || (mod && event.key.toLowerCase() === 'k')) {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        return
      }
      if (typing) {
        if (el === inputRef.current && event.key === 'Escape') {
          setQuery('')
          if (mode === 'tools') applyToolQuery('')
          inputRef.current?.blur()
        }
        return
      }
      if (mod || event.altKey) return
      // Shift + letter opens a site the user linked to that letter.
      if (event.shiftKey) {
        const key = event.key.toLowerCase()
        if (/^[a-z]$/.test(key)) {
          const href = data.siteShortcuts[key]
          if (href) {
            event.preventDefault()
            openTool(href)
          }
        }
        return
      }
      if (event.key === '1') {
        event.preventDefault()
        switchMode('google')
        return
      }
      if (event.key === '2') {
        event.preventDefault()
        switchMode('tools')
        return
      }
      if (event.key === '`') {
        event.preventDefault()
        setNewTab((value) => !value)
        return
      }
      if (event.key === '8') {
        if (lastUsedRef.current) {
          event.preventDefault()
          openTool(lastUsedRef.current)
        }
        return
      }
      if (event.key === '9') {
        event.preventDefault()
        setToolModal({ tool: null })
        return
      }
      if (event.key === '0') {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mode === 'google') {
      const q = query.trim()
      if (q) openTool(`https://www.google.com/search?q=${encodeURIComponent(q)}`)
      return
    }
    if (filtered[0]) openTool(filtered[0].href)
  }

  // Build the context menu entries for the current right-click target.
  let menuEntries: MenuEntry[] = []
  if (menu?.tool) {
    const tool = data.tools.find((item) => item.id === menu.tool?.id) ?? menu.tool
    menuEntries = [
      {
        label: tool.favorite ? 'Remove from favorites' : 'Add to favorites',
        icon: <Star className={cx('size-4', tool.favorite && 'fill-accent text-accent')} />,
        onSelect: () => toggleFavorite(tool.id),
      },
      {
        label: 'Move to category',
        icon: <ArrowRightLeft className="size-4" />,
        children: data.categories.map((item) => ({
          label: item,
          active: tool.category === item,
          onSelect: () => moveTool(tool.id, item),
        })),
      },
      { label: 'Edit', icon: <Pencil className="size-4" />, onSelect: () => setToolModal({ tool }) },
      { label: 'Delete', icon: <Trash2 className="size-4" />, danger: true, onSelect: () => deleteTool(tool.id) },
    ]
  } else if (menu?.category) {
    const name = menu.category
    const pinned = data.pinnedTabs.includes(name)
    menuEntries = [
      {
        label: pinned ? 'Unpin tab' : 'Pin tab',
        icon: <Pin className={cx('size-4', pinned && 'fill-current text-accent')} />,
        onSelect: () => togglePinTab(name),
      },
      {
        label: 'Rename',
        icon: <Pencil className="size-4" />,
        onSelect: () => setCategoryModal({ from: name }),
      },
      {
        label: 'Delete',
        icon: <Trash2 className="size-4" />,
        danger: true,
        onSelect: () =>
          setConfirmDelete({
            category: name,
            count: data.tools.filter((tool) => tool.category === name).length,
          }),
      },
    ]
  }

  return (
    <main className="relative overflow-hidden pb-16 pt-6 sm:pt-8">
      <Aurora intensity={0.55} />
      <div aria-hidden className="grid-lines absolute inset-x-0 top-0 h-[420px]" />
      <div aria-hidden className="noise pointer-events-none absolute inset-0" />

      <Container className="relative">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease }}
            className="text-balance text-[24px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[32px]"
          >
            {hub.title}
          </motion.h1>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease }}
            className="mt-4 w-full max-w-xl"
          >
            {slashHint && (
              <div className="mb-2.5 flex items-center justify-center">
                <button
                  type="button"
                  onClick={acceptSlashHint}
                  title="Press Tab to fix"
                  className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-[12px] text-fg transition-colors hover:bg-accent/20"
                >
                  <span>
                    Did you mean <code className="rounded bg-white/[0.1] px-1 py-0.5 font-mono text-[11px]">\</code>?
                  </span>
                  <span className="text-muted">Search in {slashHint.category}</span>
                  <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-sans text-[10px] text-muted">Tab</kbd>
                </button>
              </div>
            )}
            {mode === 'tools' && filtered[0] && (
              <div className="mb-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-faint">
                <span className="inline-flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-sans text-[11px] text-muted">↵</kbd>
                    Enter opens
                  </span>
                  <span className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-1 text-fg">
                    <ToolIcon tool={filtered[0]} className="size-3.5" />
                    <span className="truncate">{filtered[0].name}</span>
                  </span>
                </span>
                <span className="hidden sm:inline">Shift+Enter: {newTab ? 'same tab' : 'new tab'}</span>
              </div>
            )}
            <form
              action="https://www.google.com/search"
              method="get"
              onSubmit={onSubmit}
              className="depth relative flex h-13 items-center rounded-control-lg bg-bg/60 pl-4 pr-2 backdrop-blur transition-[--depth-edge] focus-within:[--depth-edge:rgb(16_185_129/0.7)]"
            >
              <Search className="size-4 shrink-0 text-faint" />
              <label className="sr-only" htmlFor="hub-search">
                {mode === 'google' ? 'Search Google' : 'Search tools'}
              </label>
              <input
                ref={inputRef}
                id="hub-search"
                type="search"
                name={mode === 'google' ? 'q' : undefined}
                required={mode === 'google'}
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  // Tab accepts the "/" -> "\" hint in Tools mode.
                  if (mode === 'tools' && event.key === 'Tab' && slashHint) {
                    event.preventDefault()
                    acceptSlashHint()
                    return
                  }
                  // Shift+Enter opens the top result with the opposite new tab setting.
                  if (mode === 'tools' && event.key === 'Enter' && event.shiftKey) {
                    event.preventDefault()
                    if (filtered[0]) openTool(filtered[0].href, !newTab)
                  }
                }}
                placeholder={mode === 'google' ? hub.searchPlaceholderGoogle : hub.searchPlaceholderTools}
                autoComplete="off"
                className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] text-fg outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('')
                    if (mode === 'tools') applyToolQuery('')
                    inputRef.current?.focus()
                  }}
                  className="grid size-9 shrink-0 place-items-center rounded-[11px] text-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
                >
                  <X className="size-4" />
                </button>
              )}
              {mode === 'google' && (
                <button
                  type="submit"
                  className="ml-1 inline-flex h-9 shrink-0 items-center rounded-[11px] bg-fg px-3.5 text-[13px] font-medium text-bg transition-opacity hover:opacity-90"
                >
                  Search
                </button>
              )}
            </form>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[12px] text-faint">
              <button
                type="button"
                onClick={() => switchMode('google')}
                aria-pressed={mode === 'google'}
                className={cx(
                  'inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 font-medium transition-colors',
                  mode === 'google'
                    ? 'depth relative bg-white/[0.1] text-fg'
                    : 'bg-white/[0.03] text-muted hover:bg-white/[0.07] hover:text-fg',
                )}
              >
                <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-sans text-[11px]">1</kbd>
                Google
              </button>
              <button
                type="button"
                onClick={() => switchMode('tools')}
                aria-pressed={mode === 'tools'}
                className={cx(
                  'inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 font-medium transition-colors',
                  mode === 'tools'
                    ? 'depth relative bg-white/[0.1] text-fg'
                    : 'bg-white/[0.03] text-muted hover:bg-white/[0.07] hover:text-fg',
                )}
              >
                <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-sans text-[11px]">2</kbd>
                Tools
              </button>
              <button
                type="button"
                onClick={() => setNewTab((value) => !value)}
                aria-pressed={newTab}
                title="Open tools in a new tab"
                className={cx(
                  'inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 font-medium transition-colors',
                  newTab ? 'bg-white/[0.1] text-fg' : 'bg-white/[0.03] text-muted hover:bg-white/[0.07] hover:text-fg',
                )}
              >
                <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-sans text-[11px]">`</kbd>
                New tab: {newTab ? 'On' : 'Off'}
              </button>
            </div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease }}
          className="mt-5 flex items-center justify-center gap-2"
        >
          <div className="tab-scroll min-w-0 flex-1 overflow-x-auto">
            <div className="mx-auto flex w-max items-center gap-2 px-0.5 py-1">
              {orderedTabs.map((item) => {
                const active = activeCategory === item
                const pinned = data.pinnedTabs.includes(item)
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => selectCategory(item, true)}
                    onContextMenu={(event) => openCategoryMenu(item, event)}
                    aria-pressed={active}
                    title={pinned ? `${item} (pinned)` : item}
                    className={cx(
                      'inline-flex h-9 shrink-0 items-center rounded-[12px] px-3.5 text-[13px] font-medium transition-colors',
                      active
                        ? 'depth relative bg-fg text-bg [--depth-edge:rgb(255_255_255/0.5)]'
                        : 'depth relative bg-white/[0.04] text-muted hover:bg-white/[0.08] hover:text-fg',
                    )}
                  >
                    {pinned && <Pin className="mr-1.5 size-3 fill-current opacity-70" />}
                    {item}
                  </button>
                )
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCategoryModal({ from: null })}
            title="Add tab"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[12px] border border-dashed border-line-strong px-3 text-[12px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-fg"
          >
            <Plus className="size-3.5" />
            Tab
          </button>
          <button
            type="button"
            onClick={() => setToolModal({ tool: null })}
            title="Add tool"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[12px] border border-dashed border-line-strong px-3 text-[12px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-fg"
          >
            <Plus className="size-3.5" />
            Tool
          </button>
        </motion.div>

        {activeCategory === 'MAIN' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.16, ease }}
            className="mt-5 flex flex-col gap-5"
          >
            <ToolMarquee
              label={hub.favoritesLabel}
              items={favorites}
              direction="left"
              newTab={newTab}
              onToolContextMenu={openToolMenu}
              onToolOpen={(tool) => rememberHref(tool.href)}
            />
            <ToolMarquee
              label={hub.allLabel}
              items={data.tools}
              direction="right"
              newTab={newTab}
              onToolContextMenu={openToolMenu}
              onToolOpen={(tool) => rememberHref(tool.href)}
            />
          </motion.div>
        )}

        <div className="mt-5">
          {filtered.length > 0 ? (
            activeCategory === 'ALL' || activeCategory === FAVORITES_TAB ? (
              <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                {filtered.map((tool, index) => (
                  <motion.div
                    key={tool.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(index * 0.03, 0.24), ease }}
                  >
                    <ToolTile
                      tool={tool}
                      newTab={newTab}
                      onContextMenu={openToolMenu}
                      onOpen={(item) => rememberHref(item.href)}
                    />
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((tool, index) => (
                  <motion.div
                    key={tool.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(index * 0.03, 0.24), ease }}
                  >
                    <ToolCard
                      tool={tool}
                      newTab={newTab}
                      onContextMenu={openToolMenu}
                      onOpen={(item) => rememberHref(item.href)}
                    />
                  </motion.div>
                ))}
              </div>
            )
          ) : activeCategory === 'MAIN' ? null : (
            <div className="depth relative mx-auto max-w-md rounded-card-sm bg-surface px-6 py-12 text-center">
              <p className="text-[16px] font-medium text-fg">
                {activeCategory === FAVORITES_TAB ? hub.favoritesEmptyTitle : hub.emptyTitle}
              </p>
              <p className="mt-2 text-[14px] text-muted">
                {activeCategory === FAVORITES_TAB ? hub.favoritesEmptyBody : hub.emptyBody}
              </p>
            </div>
          )}
        </div>
      </Container>

      {menu && menuEntries.length > 0 && (
        <ContextMenu x={menu.x} y={menu.y} entries={menuEntries} onClose={() => setMenu(null)} />
      )}

      {shortcutsOpen && <ShortcutOverlay onClose={() => setShortcutsOpen(false)} />}

      {toolModal && (
        <ToolModal
          tool={toolModal.tool}
          categories={data.categories}
          onSave={(input) => {
            if (toolModal.tool) updateTool(toolModal.tool.id, input)
            else addTool(input)
          }}
          onClose={() => setToolModal(null)}
        />
      )}

      {categoryModal && (
        <CategoryModal
          title={categoryModal.from ? 'Rename tab' : 'Add tab'}
          initial={categoryModal.from ?? ''}
          categories={tabs}
          ignore={categoryModal.from ?? undefined}
          onSubmit={(name) => {
            const from = categoryModal.from
            if (from) {
              renameCategory(from, name)
              if (activeRef.current === from) selectCategory(name)
            } else {
              addCategory(name)
              selectCategory(name)
            }
          }}
          onClose={() => setCategoryModal(null)}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          title={`Delete "${confirmDelete.category}"?`}
          message={
            confirmDelete.count > 0
              ? `${confirmDelete.count} tool${confirmDelete.count === 1 ? '' : 's'} in this tab move to ${FIXED_TAB}. Nothing is lost.`
              : `This tab is empty. Its tools would move to ${FIXED_TAB}.`
          }
          confirmLabel="Delete tab"
          onConfirm={() => {
            const name = confirmDelete.category
            deleteCategory(name)
            if (activeRef.current === name) selectCategory(FIXED_TAB)
          }}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </main>
  )
}
