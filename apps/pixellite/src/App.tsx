import { useRef, useState } from 'react'
import { PDFDocument } from 'pdf-lib'

type Format = 'png' | 'jpeg' | 'webp' | 'pdf'

type Result = {
  url: string
  size: number
  width: number
  height: number
  fileName: string
}

type Item = {
  id: string
  name: string
  srcUrl: string
  width: number
  height: number
  originalSize: number
  result?: Result
  error?: string
}

const FORMATS: { key: Format; label: string; ext: string; mime: string }[] = [
  { key: 'png', label: 'PNG', ext: 'png', mime: 'image/png' },
  { key: 'jpeg', label: 'JPG', ext: 'jpg', mime: 'image/jpeg' },
  { key: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp' },
  { key: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf' },
]

// A4 in PDF points.
const A4_WIDTH = 595.28
const A4_HEIGHT = 841.89

type PdfResult = {
  url: string
  size: number
  fileName: string
  pages: number
}

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function baseName(name: string): string {
  return name.replace(/\.[^./\\]+$/, '') || 'image'
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This file could not be read as an image.'))
    image.src = src
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('The browser could not encode this image.'))
      },
      mime,
      quality,
    )
  })
}

function targetSize(
  imageWidth: number,
  imageHeight: number,
  widthText: string,
  heightText: string,
  lock: boolean,
): { width: number; height: number } {
  const widthValue = widthText ? Math.round(Number(widthText)) : 0
  const heightValue = heightText ? Math.round(Number(heightText)) : 0
  const hasWidth = Number.isFinite(widthValue) && widthValue > 0
  const hasHeight = Number.isFinite(heightValue) && heightValue > 0
  let width = imageWidth
  let height = imageHeight
  if (lock) {
    if (hasWidth) {
      width = widthValue
      height = Math.round((widthValue / imageWidth) * imageHeight)
    } else if (hasHeight) {
      height = heightValue
      width = Math.round((heightValue / imageHeight) * imageWidth)
    }
  } else {
    if (hasWidth) width = widthValue
    if (hasHeight) height = heightValue
  }
  return {
    width: Math.max(1, Math.min(12000, width)),
    height: Math.max(1, Math.min(12000, height)),
  }
}

const btn =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const inputClass =
  'h-9 w-full rounded-lg border border-line bg-black/25 px-3 text-[13px] outline-none placeholder:text-faint focus:border-accent/50 disabled:opacity-45'

export default function App() {
  const [items, setItems] = useState<Item[]>([])
  const [format, setFormat] = useState<Format>('webp')
  const [quality, setQuality] = useState(0.85)
  const [widthText, setWidthText] = useState('')
  const [heightText, setHeightText] = useState('')
  const [lock, setLock] = useState(true)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [pdfResult, setPdfResult] = useState<PdfResult | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const addFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList) return
    const files = [...fileList].filter((file) => file.type.startsWith('image/'))
    if (files.length === 0) {
      setError('Choose an image file (PNG, JPG, WebP, GIF...).')
      return
    }
    setError('')
    for (const file of files) {
      const srcUrl = URL.createObjectURL(file)
      try {
        const image = await loadImage(srcUrl)
        const item: Item = {
          id: makeId(),
          name: file.name,
          srcUrl,
          width: image.naturalWidth,
          height: image.naturalHeight,
          originalSize: file.size,
        }
        setItems((current) => [...current, item])
      } catch (err) {
        URL.revokeObjectURL(srcUrl)
        setError(err instanceof Error ? err.message : 'Could not read that image.')
      }
    }
  }

  const dropPdfResult = () => {
    setPdfResult((current) => {
      if (current) URL.revokeObjectURL(current.url)
      return null
    })
  }

  const removeItem = (id: string) => {
    dropPdfResult()
    setItems((current) => {
      const target = current.find((item) => item.id === id)
      if (target) {
        URL.revokeObjectURL(target.srcUrl)
        if (target.result) URL.revokeObjectURL(target.result.url)
      }
      return current.filter((item) => item.id !== id)
    })
  }

  const clearAll = () => {
    for (const item of items) {
      URL.revokeObjectURL(item.srcUrl)
      if (item.result) URL.revokeObjectURL(item.result.url)
    }
    setItems([])
    setError('')
    dropPdfResult()
  }

  /** Draws one image onto a canvas at the requested size and returns a JPEG blob. */
  const renderJpeg = async (item: Item, maxSide?: number): Promise<{ blob: Blob; width: number; height: number }> => {
    const image = await loadImage(item.srcUrl)
    const size = targetSize(item.width, item.height, widthText, heightText, lock)
    if (maxSide && (size.width > maxSide || size.height > maxSide)) {
      const scale = maxSide / Math.max(size.width, size.height)
      size.width = Math.max(1, Math.round(size.width * scale))
      size.height = Math.max(1, Math.round(size.height * scale))
    }
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is not available in this browser.')
    // JPG has no transparency; fill with white first.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, size.width, size.height)
    const blob = await canvasToBlob(canvas, 'image/jpeg', quality)
    return { blob, width: size.width, height: size.height }
  }

  const makePdf = async () => {
    const pdf = await PDFDocument.create()
    for (const item of items) {
      // Cap the embedded image at 2400px so big photos do not make a huge file.
      const { blob } = await renderJpeg(item, 2400)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const embedded = await pdf.embedJpg(bytes)
      const page = pdf.addPage([A4_WIDTH, A4_HEIGHT])
      const scale = Math.min(A4_WIDTH / embedded.width, A4_HEIGHT / embedded.height)
      const drawWidth = embedded.width * scale
      const drawHeight = embedded.height * scale
      page.drawImage(embedded, {
        x: (A4_WIDTH - drawWidth) / 2,
        y: (A4_HEIGHT - drawHeight) / 2,
        width: drawWidth,
        height: drawHeight,
      })
    }
    const bytes = await pdf.save()
    const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' })
    const fileName = items.length === 1 ? `${baseName(items[0].name)}.pdf` : 'pixellite.pdf'
    const result: PdfResult = {
      url: URL.createObjectURL(blob),
      size: blob.size,
      fileName,
      pages: items.length,
    }
    setPdfResult((current) => {
      if (current) URL.revokeObjectURL(current.url)
      return result
    })
  }

  const convertAll = async () => {
    if (items.length === 0 || busy) return
    setBusy(true)
    setError('')
    if (format === 'pdf') {
      try {
        await makePdf()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not build the PDF.')
      }
      setBusy(false)
      return
    }
    dropPdfResult()
    const meta = FORMATS.find((entry) => entry.key === format) ?? FORMATS[0]
    for (const item of items) {
      try {
        const image = await loadImage(item.srcUrl)
        const size = targetSize(item.width, item.height, widthText, heightText, lock)
        const canvas = document.createElement('canvas')
        canvas.width = size.width
        canvas.height = size.height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas is not available in this browser.')
        if (format === 'jpeg') {
          // JPG has no transparency; fill with white first.
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, size.width, size.height)
        }
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(image, 0, 0, size.width, size.height)
        // Drawing onto a new canvas drops all EXIF / GPS / camera metadata.
        const blob = await canvasToBlob(canvas, meta.mime, format === 'png' ? undefined : quality)
        const url = URL.createObjectURL(blob)
        const result: Result = {
          url,
          size: blob.size,
          width: size.width,
          height: size.height,
          fileName: `${baseName(item.name)}.${meta.ext}`,
        }
        setItems((current) =>
          current.map((entry) => {
            if (entry.id !== item.id) return entry
            if (entry.result) URL.revokeObjectURL(entry.result.url)
            return { ...entry, result, error: undefined }
          }),
        )
      } catch (err) {
        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id
              ? { ...entry, result: undefined, error: err instanceof Error ? err.message : 'Conversion failed.' }
              : entry,
          ),
        )
      }
    }
    setBusy(false)
  }

  const convertedCount = items.filter((item) => item.result).length
  const totalOriginal = items.reduce((sum, item) => sum + item.originalSize, 0)
  const totalResult = items.reduce((sum, item) => sum + (item.result?.size ?? 0), 0)

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="shrink-0 border-b border-line">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid grid-cols-2 gap-0.5 rounded-lg bg-accent p-1.5">
              <span className="size-1.5 rounded-[2px] bg-bg" />
              <span className="size-1.5 rounded-[2px] bg-bg/50" />
              <span className="size-1.5 rounded-[2px] bg-bg/50" />
              <span className="size-1.5 rounded-[2px] bg-bg" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.02em]">PixelLite</span>
          </div>
          <span className="hidden text-[12px] text-muted sm:block">Images never leave your device.</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-5 sm:px-6">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            void addFiles(event.target.files)
            event.target.value = ''
          }}
        />

        {items.length === 0 ? (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragOver(false)
              void addFiles(event.dataTransfer.files)
            }}
            className={cx(
              'flex min-h-[320px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center transition-colors',
              dragOver ? 'border-accent bg-accent/[0.08]' : 'border-line-strong bg-panel hover:border-accent/50',
            )}
          >
            <span className="grid size-12 place-items-center rounded-2xl bg-accent/15 text-accent">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 16V4m0 0-4 4m4-4 4 4" />
                <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              </svg>
            </span>
            <span className="text-[16px] font-medium">Drop images here or click to choose</span>
            <span className="text-[13px] text-muted">PNG, JPG, WebP, GIF · convert, resize and compress in your browser</span>
          </button>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left: images */}
            <section className="flex min-w-0 flex-col gap-3">
              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragOver(false)
                  void addFiles(event.dataTransfer.files)
                }}
                className={cx(
                  'flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed px-4 py-3 transition-colors',
                  dragOver ? 'border-accent bg-accent/[0.08]' : 'border-line-strong bg-panel',
                )}
              >
                <span className="text-[12px] text-muted">
                  {items.length} image{items.length === 1 ? '' : 's'} · {formatBytes(totalOriginal)}
                  {convertedCount > 0 && ` → ${formatBytes(totalResult)}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
                    Add images
                  </button>
                  <button type="button" className={btn} onClick={clearAll} disabled={busy}>
                    Clear
                  </button>
                </div>
              </div>

              {pdfResult && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-accent/[0.08] px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-fg">{pdfResult.fileName}</p>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {pdfResult.pages} page{pdfResult.pages === 1 ? '' : 's'} · {formatBytes(pdfResult.size)}
                    </p>
                  </div>
                  <a
                    href={pdfResult.url}
                    download={pdfResult.fileName}
                    className="inline-flex h-8 shrink-0 items-center rounded-lg bg-accent px-3 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90"
                  >
                    Download PDF
                  </a>
                </div>
              )}

              <ul className="flex flex-col gap-2.5">
                {items.map((item) => {
                  const saved = item.result ? Math.round((1 - item.result.size / item.originalSize) * 100) : 0
                  return (
                    <li key={item.id} className="flex gap-3 rounded-2xl border border-line bg-panel p-3">
                      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-black/30">
                        <img src={item.result?.url ?? item.srcUrl} alt="" className="max-h-full max-w-full object-contain" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-[13px] font-medium text-fg">{item.name}</p>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            disabled={busy}
                            title="Remove"
                            className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] text-faint transition-colors hover:bg-white/[0.06] hover:text-fg disabled:opacity-40"
                          >
                            Remove
                          </button>
                        </div>
                        <p className="mt-0.5 text-[12px] text-muted">
                          {item.width} × {item.height} px · {formatBytes(item.originalSize)}
                        </p>
                        {item.error ? (
                          <p className="mt-1.5 text-[12px] text-red-300">{item.error}</p>
                        ) : format === 'pdf' ? (
                          <p className="mt-1.5 text-[12px] text-faint">
                            {pdfResult && pdfResult.pages === items.length ? 'Included in the PDF above.' : 'Each image becomes one PDF page.'}
                          </p>
                        ) : item.result ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-accent/15 px-2.5 py-1 text-[11px] text-fg">
                              {item.result.width} × {item.result.height} px · {formatBytes(item.result.size)}
                              {saved > 0 ? ` · ${saved}% smaller` : saved < 0 ? ` · ${Math.abs(saved)}% larger` : ''}
                            </span>
                            <a
                              href={item.result.url}
                              download={item.result.fileName}
                              className="inline-flex h-7 items-center rounded-lg bg-accent px-2.5 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90"
                            >
                              Download
                            </a>
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[12px] text-faint">Not converted yet.</p>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>

            {/* Right: settings */}
            <aside className="flex h-fit flex-col gap-4 rounded-2xl border border-line bg-panel p-4 lg:sticky lg:top-4">
              <div>
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Output format</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {FORMATS.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => setFormat(entry.key)}
                      aria-pressed={format === entry.key}
                      className={cx(
                        'h-9 rounded-lg text-[12px] font-medium transition-colors',
                        format === entry.key
                          ? 'bg-fg text-bg'
                          : 'border border-line text-muted hover:border-line-strong hover:text-fg',
                      )}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
                {format === 'pdf' && (
                  <p className="mt-1.5 text-[11px] leading-4 text-faint">
                    All images go into one PDF in this order. Each image is one A4 page, centered and fitted.
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="quality" className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
                    Quality
                  </label>
                  <span className="font-mono text-[12px] text-muted">
                    {format === 'png' ? 'lossless' : `${Math.round(quality * 100)}%`}
                  </span>
                </div>
                <input
                  id="quality"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={quality}
                  disabled={format === 'png'}
                  onChange={(event) => setQuality(Number(event.target.value))}
                  className="w-full disabled:opacity-40"
                />
                {format !== 'png' && (
                  <div className="mt-0.5 flex justify-between text-[10px] text-faint">
                    <span>Smaller file</span>
                    <span>Better quality</span>
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Resize</span>
                  <button
                    type="button"
                    onClick={() => setLock((value) => !value)}
                    aria-pressed={lock}
                    className={cx(
                      'rounded-md px-2 py-0.5 text-[11px] transition-colors',
                      lock ? 'bg-accent/15 text-fg' : 'text-faint hover:text-fg',
                    )}
                  >
                    {lock ? 'Aspect locked' : 'Aspect free'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="resize-w" className="mb-1 block text-[11px] text-faint">
                      Width (px)
                    </label>
                    <input
                      id="resize-w"
                      type="number"
                      min={1}
                      inputMode="numeric"
                      value={widthText}
                      placeholder="original"
                      onChange={(event) => setWidthText(event.target.value.replace(/[^\d]/g, ''))}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="resize-h" className="mb-1 block text-[11px] text-faint">
                      Height (px)
                    </label>
                    <input
                      id="resize-h"
                      type="number"
                      min={1}
                      inputMode="numeric"
                      value={heightText}
                      placeholder="original"
                      disabled={lock}
                      onChange={(event) => setHeightText(event.target.value.replace(/[^\d]/g, ''))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] leading-4 text-faint">
                  Leave blank to keep the original size. With the lock on, the other side follows the image ratio.
                </p>
              </div>

              <div className="rounded-xl border border-line bg-black/20 px-3 py-2.5">
                <label className="flex items-start gap-2.5 text-[12px] text-fg">
                  <input type="checkbox" checked disabled className="mt-0.5 accent-accent" />
                  <span>
                    Remove EXIF and location data
                    <span className="mt-0.5 block text-[11px] font-normal text-faint">
                      Always on. Each image is redrawn on a new canvas, so camera, date and GPS tags are dropped.
                    </span>
                  </span>
                </label>
              </div>

              {error && <p className="text-[12px] text-red-300">{error}</p>}

              <button
                type="button"
                onClick={() => void convertAll()}
                disabled={busy || items.length === 0}
                className="h-10 w-full rounded-xl bg-accent text-[13px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy
                  ? format === 'pdf'
                    ? 'Making PDF…'
                    : 'Converting…'
                  : format === 'pdf'
                    ? `Make PDF (${items.length} page${items.length === 1 ? '' : 's'})`
                    : `Convert ${items.length > 1 ? `all (${items.length})` : 'image'}`}
              </button>
              <p className="text-center text-[11px] text-faint">
                Files are processed locally and never uploaded.
              </p>
            </aside>
          </div>
        )}
      </main>

      <span className="pointer-events-none fixed bottom-2 right-3 z-40 text-[10px] font-medium uppercase tracking-[0.12em] text-faint/80">
        Team FREESERVICES
      </span>
    </div>
  )
}
