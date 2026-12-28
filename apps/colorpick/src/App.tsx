import { Check, Copy, ImagePlus, Pipette, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import {
  buildPalettes,
  cssHsl,
  cssRgb,
  nearestTailwind,
  normalizeHex,
  rgbToHex,
} from './lib/color'

type ImageInfo = {
  url: string
  name: string
  width: number
  height: number
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }

const btnBase =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const btnGhost = `${btnBase} border border-line text-muted hover:border-line-strong hover:text-fg`
const btnPrimary = `${btnBase} bg-accent font-semibold text-bg hover:opacity-90`

const MAX_CANVAS_SIDE = 1600

function getEyeDropper(): EyeDropperCtor | null {
  if (typeof window === 'undefined') return null
  const ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
  return typeof ctor === 'function' ? ctor : null
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read this image.'))
    img.src = url
  })
}

export default function App() {
  const [hex, setHex] = useState('#58a6ff')
  const [hexInput, setHexInput] = useState('#58a6ff')
  const [image, setImage] = useState<ImageInfo | null>(null)
  const [marker, setMarker] = useState<{ x: number; y: number } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [eyeDropperReady] = useState(() => getEyeDropper() !== null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageUrlRef = useRef<string | null>(null)
  const loadIdRef = useRef(0)
  imageUrlRef.current = image?.url ?? null

  useEffect(() => {
    return () => {
      loadIdRef.current += 1
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current)
    }
  }, [])

  const applyColor = (next: string, keepMarker = false) => {
    const normalized = normalizeHex(next)
    if (!normalized) return
    setHex(normalized)
    setHexInput(normalized)
    if (!keepMarker) setMarker(null)
  }

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1200)
    } catch {
      // Clipboard can be blocked; the value stays selectable.
    }
  }

  const acceptFile = async (file: File | null | undefined) => {
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
      setError('Please pick an image file (PNG, JPG, WebP or GIF).')
      return
    }
    const loadId = loadIdRef.current + 1
    loadIdRef.current = loadId
    setError('')
    const url = URL.createObjectURL(file)
    try {
      const img = await loadImage(url)
      if (loadIdRef.current !== loadId) {
        URL.revokeObjectURL(url)
        return
      }
      const scale = Math.min(1, MAX_CANVAS_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
      const width = Math.max(1, Math.round(img.naturalWidth * scale))
      const height = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('Canvas is not available in this browser.')
      // Transparent areas are read as white, which matches how they look on most pages.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(img, 0, 0, width, height)
      canvasRef.current = canvas
      setImage((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return { url, name: file.name, width: img.naturalWidth, height: img.naturalHeight }
      })
      setMarker(null)
    } catch (err) {
      URL.revokeObjectURL(url)
      if (loadIdRef.current !== loadId) return
      setError(err instanceof Error ? err.message : 'Could not read this image.')
    }
  }

  // Paste an image with Ctrl+V.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items
      if (!items) return
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            event.preventDefault()
            void acceptFile(file)
            return
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const pickFromScreen = async () => {
    const Ctor = getEyeDropper()
    if (!Ctor) return
    try {
      const result = await new Ctor().open()
      applyColor(result.sRGBHex)
    } catch {
      // The user cancelled the picker.
    }
  }

  const pickFromPixel = (event: React.MouseEvent<HTMLImageElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    const cx = Math.min(canvas.width - 1, Math.floor(px * canvas.width))
    const cy = Math.min(canvas.height - 1, Math.floor(py * canvas.height))
    const data = ctx.getImageData(cx, cy, 1, 1).data
    setMarker({ x: px * 100, y: py * 100 })
    applyColor(rgbToHex({ r: data[0], g: data[1], b: data[2] }), true)
  }

  const removeImage = () => {
    loadIdRef.current += 1
    canvasRef.current = null
    setImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    setMarker(null)
  }

  const tailwind = useMemo(() => nearestTailwind(hex), [hex])
  const palettes = useMemo(() => buildPalettes(hex), [hex])

  const valueRows = [
    { key: 'rgb', label: 'RGB', value: cssRgb(hex) },
    { key: 'hsl', label: 'HSL', value: cssHsl(hex) },
  ]

  const CopyIcon = ({ active }: { active: boolean }) =>
    active ? <Check className="size-3.5" /> : <Copy className="size-3.5" />

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="grid grid-cols-2 gap-[3px]">
              <span className="size-1.5 rounded-full bg-bg" />
              <span className="size-1.5 rounded-full bg-bg/50" />
              <span className="size-1.5 rounded-full bg-bg/50" />
              <span className="size-1.5 rounded-full bg-bg" />
            </span>
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">ColorPick</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">100% local</span>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Pick any color and get every code
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Click a spot on an image or use the screen eyedropper. Copy the HEX, RGB, HSL and closest Tailwind color at
            once, then try a matching palette below. Images stay on this device.
          </p>
        </div>

        <section
          className={`rounded-2xl border bg-panel p-4 transition-colors sm:p-5 ${
            dragging ? 'border-accent/60' : 'border-line'
          }`}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void acceptFile(event.dataTransfer.files?.[0])
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp"
            className="hidden"
            onChange={(event) => void acceptFile(event.target.files?.[0])}
          />

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            {/* Left: image picker */}
            <div className="flex min-w-0 flex-col gap-3">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Pick from an image</span>

              {!image ? (
                <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong bg-black/20 px-4 py-10 text-center">
                  <ImagePlus className="size-6 text-faint" />
                  <p className="text-[14px] font-medium">Drop an image here</p>
                  <p className="max-w-sm text-[12px] leading-5 text-muted">
                    PNG, JPG, WebP or GIF. You can also paste a screenshot with Ctrl+V. Then click any spot to read its
                    color.
                  </p>
                  <button type="button" className={btnPrimary} onClick={() => fileInputRef.current?.click()}>
                    Choose an image
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex min-h-[200px] items-center justify-center overflow-hidden rounded-xl border border-line bg-black/30 p-2">
                    <div className="relative inline-block leading-none">
                      <img
                        src={image.url}
                        alt="Image to pick colors from"
                        onClick={pickFromPixel}
                        draggable={false}
                        className="block h-auto max-h-[400px] w-auto max-w-full cursor-crosshair rounded-lg select-none"
                      />
                      {marker && (
                        <span
                          aria-hidden
                          className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.55)]"
                          style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 text-[11px] text-muted">
                      <span className="block truncate">{image.name}</span>
                      <span className="text-faint">
                        {image.width}×{image.height} · Click the image to pick a color
                      </span>
                    </p>
                    <div className="flex items-center gap-2">
                      <button type="button" className={btnGhost} onClick={() => fileInputRef.current?.click()}>
                        Change
                      </button>
                      <button type="button" className={btnGhost} onClick={removeImage}>
                        <X className="size-4" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right: selected color */}
            <div className="flex min-w-0 flex-col gap-3">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Selected color</span>

              <div className="flex items-stretch gap-3">
                <div
                  className="h-20 w-20 shrink-0 rounded-xl border border-white/10 shadow-inner"
                  style={{ background: hex }}
                  aria-label={`Selected color ${hex}`}
                />
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                  <button
                    type="button"
                    className={`${btnPrimary} w-full`}
                    onClick={() => void pickFromScreen()}
                    disabled={!eyeDropperReady}
                    title={
                      eyeDropperReady
                        ? 'Pick a color anywhere on your screen'
                        : 'The screen picker works in Chrome, Edge and Opera'
                    }
                  >
                    <Pipette className="size-4" />
                    Pick from screen
                  </button>
                  <label className="flex h-10 items-center gap-2 rounded-xl border border-line bg-black/25 px-2.5 text-[12px] text-muted">
                    <span className="shrink-0">Color box</span>
                    <span className="ml-auto flex items-center gap-2">
                      <input
                        type="color"
                        value={hex}
                        onChange={(event) => applyColor(event.target.value)}
                        aria-label="Choose a color"
                        className="h-7 w-10 cursor-pointer rounded-md border border-line bg-transparent p-0"
                      />
                      <span className="font-mono text-[12px] text-fg">{hex}</span>
                    </span>
                  </label>
                </div>
              </div>

              {!eyeDropperReady && (
                <p className="text-[11px] leading-5 text-faint">
                  The screen picker works in Chrome, Edge and Opera. In other browsers, pick from an image or use the
                  color box.
                </p>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 rounded-xl border border-line bg-black/20 px-3 py-2">
                  <span className="w-14 shrink-0 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">HEX</span>
                  <input
                    value={hexInput}
                    onChange={(event) => {
                      const value = event.target.value
                      setHexInput(value)
                      const normalized = normalizeHex(value)
                      if (normalized) {
                        setHex(normalized)
                        setMarker(null)
                      }
                    }}
                    onBlur={() => setHexInput(hex)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                    spellCheck={false}
                    autoComplete="off"
                    maxLength={7}
                    aria-label="HEX color code"
                    className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 font-mono text-[13px] text-fg outline-none focus:border-accent/50"
                  />
                  <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
                    onClick={() => void copy(hex, 'hex')}
                  >
                    <CopyIcon active={copied === 'hex'} />
                    {copied === 'hex' ? 'Copied' : 'Copy'}
                  </button>
                </div>

                {valueRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center gap-2 rounded-xl border border-line bg-black/20 px-3 py-2"
                  >
                    <span className="w-14 shrink-0 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">
                      {row.label}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg">{row.value}</span>
                    <button
                      type="button"
                      className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
                      onClick={() => void copy(row.value, row.key)}
                    >
                      <CopyIcon active={copied === row.key} />
                      {copied === row.key ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}

                <div className="flex items-center gap-2 rounded-xl border border-line bg-black/20 px-3 py-2">
                  <span className="w-14 shrink-0 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">
                    Tailwind
                  </span>
                  <span
                    className="size-5 shrink-0 rounded-md border border-white/15"
                    style={{ background: tailwind.hex }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-mono text-[13px] text-fg">{tailwind.name}</span>
                    <span className="ml-1.5 text-[11px] text-faint">
                      {tailwind.exact ? 'exact match' : `nearest ≈ ${tailwind.hex}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
                    onClick={() => void copy(tailwind.name, 'tailwind')}
                    title="Copy the Tailwind color name"
                  >
                    <CopyIcon active={copied === 'tailwind'} />
                    {copied === 'tailwind' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-5 text-faint">
                Tailwind shows the closest color from the default palette. An exact match means it is the same color.
              </p>
            </div>
          </div>

          {error && (
            <p className="mt-4 rounded-xl border border-accent/30 bg-accent/[0.08] px-3.5 py-2.5 text-[12px] leading-5 text-fg">
              {error}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em]">Suggested palettes</h2>
              <p className="mt-0.5 text-[12px] text-muted">
                Built from {hex.toUpperCase()}. Click any color to copy its code and use it as the new base.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {palettes.map((palette) => (
              <div key={palette.name} className="rounded-2xl border border-line bg-panel p-4">
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h3 className="text-[13px] font-medium">{palette.name}</h3>
                  <span className="text-[11px] text-faint">{palette.hint}</span>
                </div>
                <div className="flex gap-2">
                  {palette.colors.map((color, index) => {
                    const key = `${palette.name}-${index}`
                    const active = copied === key
                    return (
                      <button
                        key={key}
                        type="button"
                        title={`Copy ${color.toUpperCase()}`}
                        onClick={() => {
                          applyColor(color)
                          void copy(color, key)
                        }}
                        className="group flex min-w-0 flex-1 flex-col gap-1.5 text-left"
                      >
                        <span
                          className="h-16 w-full rounded-lg border border-white/10 transition-transform group-hover:-translate-y-0.5"
                          style={{ background: color }}
                        />
                        <span className="truncate font-mono text-[10px] uppercase text-muted">
                          {active ? 'Copied' : color}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <p className="pb-6 text-[12px] leading-5 text-faint">
          Tip: click the image for an exact pixel color, or use the screen picker to grab a color from any window. All
          colors and palettes are calculated in your browser.
        </p>
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
