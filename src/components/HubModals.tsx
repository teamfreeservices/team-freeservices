import { ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { FIXED_TAB, faviconFor, normalizeUrl, validateCategoryName, type IconMode, type Tool } from '../lib/hubData'
import { useHub, type ToolInput } from '../lib/hubStore'
import { cx } from '../lib/cx'
import { categoryIconKey, iconFor } from '../lib/icons'

const inputClass =
  'h-11 w-full rounded-[12px] border border-line bg-bg/60 px-3 text-[14px] text-fg outline-none transition-colors placeholder:text-faint focus:border-accent/60'
const primaryButton =
  'inline-flex h-10 items-center justify-center rounded-[12px] bg-fg px-4 text-[13px] font-medium text-bg transition-opacity hover:opacity-90 disabled:opacity-50'
const secondaryButton =
  'inline-flex h-10 items-center justify-center rounded-[12px] bg-white/[0.06] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-white/[0.1]'
const dangerButton =
  'inline-flex h-10 items-center justify-center rounded-[12px] bg-red-500/15 px-4 text-[13px] font-medium text-red-300 transition-colors hover:bg-red-500/25'

export function Modal({
  title,
  onClose,
  children,
  scrollable = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  scrollable?: boolean
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm"
      onPointerDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={(event) => event.stopPropagation()}
        className={cx(
          'depth relative my-auto w-full max-w-md rounded-card bg-surface p-6',
          scrollable && 'max-h-[85vh] overflow-y-auto',
        )}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold text-fg">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-[10px] text-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
          >
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

type FaviconState = 'idle' | 'loading' | 'ok' | 'unavailable'

// Read an image file, draw it into a 64x64 canvas and return a small data URL.
async function resizeImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Unsupported file')
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Read failed'))
    reader.readAsDataURL(file)
  })
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Image failed'))
    img.src = dataUrl
  })
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  const sw = image.naturalWidth || size
  const sh = image.naturalHeight || size
  const scale = Math.max(size / sw, size / sh)
  const dw = sw * scale
  const dh = sh * scale
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (size - dw) / 2, (size - dh) / 2, dw, dh)
  const webp = canvas.toDataURL('image/webp', 0.85)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png')
}

export function ToolModal({
  tool,
  categories,
  onSave,
  onClose,
}: {
  tool: Tool | null
  categories: string[]
  onSave: (input: ToolInput) => void
  onClose: () => void
}) {
  const [name, setName] = useState(tool?.name ?? '')
  const [url, setUrl] = useState(tool?.href ?? '')
  const [description, setDescription] = useState(tool?.description ?? '')
  // New tools always start in OTHER.
  const [category, setCategory] = useState(tool?.category ?? FIXED_TAB)
  const [iconMode, setIconMode] = useState<IconMode>(tool?.iconMode ?? 'favicon')
  const [customIcon, setCustomIcon] = useState<string | undefined>(tool?.customIcon)
  const [faviconState, setFaviconState] = useState<FaviconState>('idle')
  const [error, setError] = useState<string | null>(null)

  const normalizedHref = normalizeUrl(url)
  const faviconUrl = normalizedHref ? faviconFor(normalizedHref) : undefined

  // Probe the favicon for the typed URL. Google returns a generic icon even for
  // unknown domains, so the host is checked too. Any failure marks it unavailable.
  useEffect(() => {
    if (!normalizedHref || !faviconUrl) {
      setFaviconState('idle')
      return
    }
    setFaviconState('loading')
    let cancelled = false
    let abort: AbortController | null = null
    const timer = window.setTimeout(() => {
      const probe = new Image()
      probe.onload = () => {
        if (cancelled) return
        let origin = ''
        try {
          origin = new URL(normalizedHref).origin
        } catch {
          setFaviconState('unavailable')
          return
        }
        // A no-cors request resolves when the host answers, even without CORS.
        abort = new AbortController()
        const controller = abort
        fetch(`${origin}/`, { mode: 'no-cors', cache: 'no-store', signal: controller.signal })
          .then(() => {
            if (!cancelled) setFaviconState('ok')
          })
          .catch(() => {
            if (!cancelled) setFaviconState('unavailable')
          })
      }
      probe.onerror = () => {
        if (!cancelled) setFaviconState('unavailable')
      }
      probe.src = faviconUrl
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      abort?.abort()
    }
  }, [normalizedHref, faviconUrl])

  // If the favicon cannot be loaded, fall back to the default icon.
  useEffect(() => {
    if (faviconState === 'unavailable') {
      setIconMode((current) => (current === 'favicon' ? 'default' : current))
    }
  }, [faviconState])

  const faviconDisabled = faviconState === 'unavailable'
  const CategoryIcon = iconFor(categoryIconKey(category))

  let preview: ReactNode
  let previewHint: string
  if (iconMode === 'default') {
    preview = <CategoryIcon className="size-7" />
    previewHint = `Default icon for ${category}.`
  } else if (iconMode === 'custom') {
    preview = customIcon ? (
      <img src={customIcon} alt="" className="size-8 rounded-[6px] object-contain" />
    ) : (
      <ImagePlus className="size-6 text-faint" />
    )
    previewHint = customIcon ? 'Your uploaded image.' : 'Upload an image below.'
  } else if (faviconState === 'ok' && faviconUrl) {
    preview = <img src={faviconUrl} alt="" className="size-7 rounded-[6px] object-contain" />
    previewHint = 'Favicon from the site domain.'
  } else if (faviconState === 'loading') {
    preview = <span className="size-5 animate-pulse rounded-full bg-white/20" />
    previewHint = 'Loading favicon…'
  } else {
    preview = <CategoryIcon className="size-7" />
    previewHint = 'Favicon from the site domain.'
  }

  const loadFile = async (file: File) => {
    setError(null)
    try {
      const data = await resizeImageToDataUrl(file)
      setCustomIcon(data)
      setIconMode('custom')
    } catch {
      setError('Could not read that image. Use a PNG, JPG, SVG or WebP file.')
    }
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) {
      setError('Enter a name.')
      return
    }
    const href = normalizeUrl(url)
    if (!href) {
      setError('Enter a valid URL, for example example.com.')
      return
    }
    if (iconMode === 'custom' && !customIcon) {
      setError('Upload an image for the custom icon.')
      return
    }
    onSave({
      name: cleanName,
      href,
      description,
      category,
      iconMode,
      customIcon,
    })
    onClose()
  }

  return (
    <Modal title={tool ? 'Edit tool' : 'Add tool'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-muted">Name</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="My tool"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-muted">URL</span>
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="example.com"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-muted">Description</span>
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What is it for?"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-muted">Category</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className={cx(inputClass, 'appearance-none')}
          >
            {categories.map((item) => (
              <option key={item} value={item} className="bg-surface text-fg">
                {item}
              </option>
            ))}
          </select>
        </label>

        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-muted">Icon</span>
          <div className="grid grid-cols-3 gap-1 rounded-[12px] bg-white/[0.04] p-1">
            {(
              [
                ['favicon', 'Favicon'],
                ['custom', 'Custom'],
                ['default', 'Default'],
              ] as const
            ).map(([value, label]) => {
              const disabled = value === 'favicon' && faviconDisabled
              return (
                <button
                  key={value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={iconMode === value}
                  onClick={() => setIconMode(value)}
                  className={cx(
                    'h-9 rounded-[9px] text-[12px] font-medium transition-colors',
                    iconMode === value
                      ? 'bg-fg text-bg'
                      : 'text-muted hover:text-fg',
                    disabled && 'cursor-not-allowed opacity-40 hover:text-muted',
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>

          <div className="mt-3 flex items-center gap-3.5 rounded-[14px] bg-white/[0.03] p-3.5">
            <span className="grid size-14 shrink-0 place-items-center rounded-[16px] bg-gradient-to-br from-surface-2 to-raised text-accent">
              {preview}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-muted">Preview</span>
              <span className="block text-[11px] text-faint">{previewHint}</span>
            </span>
          </div>

          {faviconDisabled && (
            <p className="mt-2 text-[11px] text-faint">
              Can&apos;t reach a favicon for this site. The default icon is used. Change the URL to try again.
            </p>
          )}

          {iconMode === 'custom' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[12px] bg-white/[0.06] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-white/[0.1]">
                <ImagePlus className="size-4" />
                {customIcon ? 'Change image' : 'Upload image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) void loadFile(file)
                    event.target.value = ''
                  }}
                />
              </label>
              {customIcon && (
                <button
                  type="button"
                  onClick={() => setCustomIcon(undefined)}
                  className="inline-flex h-10 items-center rounded-[12px] px-3 text-[12px] text-muted transition-colors hover:text-fg"
                >
                  Remove
                </button>
              )}
              <p className="w-full text-[11px] text-faint">PNG, JPG, SVG or WebP. Saved as a 64×64 icon.</p>
            </div>
          )}
        </div>

        {error && <p className="text-[12px] text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton}>
            {tool ? 'Save' : 'Add tool'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function CategoryModal({
  title,
  initial,
  categories,
  ignore,
  onSubmit,
  onClose,
}: {
  title: string
  initial: string
  categories: string[]
  ignore?: string
  onSubmit: (name: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState<string | null>(null)

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const problem = validateCategoryName(name, categories, ignore)
    if (problem) {
      setError(problem)
      return
    }
    onSubmit(name.trim())
    onClose()
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-muted">Tab name</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="STUDY"
            className={inputClass}
          />
          <span className="mt-1.5 block text-[11px] text-faint">
            Use with the search prefix, for example \study calc.
          </span>
        </label>
        {error && <p className="text-[12px] text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-[14px] leading-relaxed text-muted">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onClose()
            onConfirm()
          }}
          className={dangerButton}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

const SHORTCUT_KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

const BUILT_IN_SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['/', '⌘K'], label: 'Focus the search box' },
  { keys: ['1'], label: 'Google search mode' },
  { keys: ['2'], label: 'Tools search mode' },
  { keys: ['`'], label: 'Open tools in a new tab: On / Off' },
  { keys: ['\\', 'tab'], label: 'Search inside a tab, for example \\math' },
  { keys: ['8'], label: 'Open the last used tool again' },
  { keys: ['9'], label: 'Add a new tool' },
  { keys: ['0'], label: 'Show or hide this shortcut sheet' },
  { keys: ['Esc'], label: 'Leave the search box' },
]

// Overlay opened with 0. Lists all shortcuts and edits Shift + key sites.
export function ShortcutOverlay({ onClose }: { onClose: () => void }) {
  const { data, setSiteShortcut, removeSiteShortcut } = useHub()
  const entries = Object.entries(data.siteShortcuts).sort(([a], [b]) => a.localeCompare(b))
  const used = new Set(entries.map(([key]) => key))
  const freeKeys = SHORTCUT_KEYS.filter((key) => !used.has(key.toLowerCase()))
  const [key, setKey] = useState(freeKeys[0] ?? 'A')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  // If the picked letter becomes used, pick the first free letter.
  const activeKey = freeKeys.includes(key) ? key : (freeKeys[0] ?? null)

  const add = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!activeKey) return
    const href = normalizeUrl(url)
    if (!href) {
      setError('Enter a valid URL, for example example.com.')
      return
    }
    setSiteShortcut(activeKey.toLowerCase(), href)
    setUrl('')
    setError(null)
  }

  const hostOf = (href: string) => {
    try {
      return new URL(href).hostname.replace(/^www\./, '')
    } catch {
      return href
    }
  }

  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} scrollable>
      <div className="space-y-2">
        {BUILT_IN_SHORTCUTS.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-3 rounded-[10px] bg-white/[0.03] px-3 py-2">
            <span className="text-[13px] text-muted">{item.label}</span>
            <span className="flex shrink-0 items-center gap-1">
              {item.keys.map((k, index) => (
                <kbd
                  key={`${k}-${index}`}
                  className="rounded-[6px] bg-white/[0.08] px-1.5 py-0.5 font-sans text-[11px] text-fg"
                >
                  {k}
                </kbd>
              ))}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <h3 className="text-[13px] font-semibold text-fg">Shift + key sites</h3>
        <p className="mt-1 text-[11px] text-faint">
          Press Shift and a letter to open a site right away. Works when you are not typing in a box.
        </p>

        {entries.length > 0 && (
          <ul className="mt-3 space-y-2">
            {entries.map(([k, href]) => (
              <li key={k} className="flex items-center gap-2 rounded-[10px] bg-white/[0.03] px-3 py-2">
                <kbd className="shrink-0 rounded-[6px] bg-white/[0.08] px-1.5 py-0.5 font-sans text-[11px] text-fg">
                  Shift + {k.toUpperCase()}
                </kbd>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-[12px] text-muted transition-colors hover:text-fg"
                  title={href}
                >
                  {hostOf(href)}
                </a>
                <button
                  type="button"
                  aria-label={`Remove Shift + ${k.toUpperCase()}`}
                  onClick={() => removeSiteShortcut(k)}
                  className="grid size-7 shrink-0 place-items-center rounded-[8px] text-muted transition-colors hover:bg-white/[0.08] hover:text-red-300"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {activeKey ? (
          <form onSubmit={add} className="mt-3 flex items-center gap-2">
            <label className="sr-only" htmlFor="shortcut-key">
              Key
            </label>
            <select
              id="shortcut-key"
              value={activeKey}
              onChange={(event) => setKey(event.target.value)}
              className={cx(inputClass, 'h-10 w-20 shrink-0 appearance-none px-2 text-center')}
            >
              {freeKeys.map((item) => (
                <option key={item} value={item} className="bg-surface text-fg">
                  {item}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="shortcut-url">
              URL
            </label>
            <input
              id="shortcut-url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value)
                setError(null)
              }}
              placeholder="example.com"
              className={cx(inputClass, 'h-10 min-w-0 flex-1')}
            />
            <button
              type="submit"
              aria-label="Add site shortcut"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-[12px] bg-fg px-3 text-[13px] font-medium text-bg transition-opacity hover:opacity-90"
            >
              <Plus className="size-4" />
              Add
            </button>
          </form>
        ) : (
          <p className="mt-3 text-[11px] text-faint">All 26 letters are in use. Remove one to add another.</p>
        )}
        {error && <p className="mt-2 text-[12px] text-red-400">{error}</p>}
      </div>
    </Modal>
  )
}

export function SyncConflictModal() {
  const { conflict, resolveConflict } = useHub()
  if (!conflict) return null
  const cloudTabs = conflict.categories.length
  const cloudTools = conflict.tools.length
  return (
    <Modal title="Sync with cloud?" onClose={() => void resolveConflict('local')}>
      <p className="text-[14px] leading-relaxed text-muted">
        This device has local changes. Your cloud account also has saved data ({cloudTabs} tabs, {cloudTools} tools).
        Choose which one to keep.
      </p>
      <div className="mt-5 flex flex-col gap-2">
        <button type="button" onClick={() => void resolveConflict('cloud')} className={primaryButton}>
          Load cloud data
        </button>
        <button type="button" onClick={() => void resolveConflict('local')} className={secondaryButton}>
          Overwrite with this device&apos;s data
        </button>
      </div>
      <p className="mt-3 text-center text-[11px] text-faint">
        Loading cloud data replaces this device&apos;s tabs and tools.
      </p>
    </Modal>
  )
}
