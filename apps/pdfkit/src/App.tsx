import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  baseName,
  canvasToBlob,
  countPages,
  downloadBlob,
  extractPages,
  formatBytes,
  mergePdfs,
  openPdfWithPdfJs,
  parseRanges,
  readBytes,
  renderPdfPage,
  type LoadedPdf,
} from './lib/pdf'

type ToolKey = 'merge' | 'split' | 'image'

const TOOLS: { key: ToolKey; label: string }[] = [
  { key: 'merge', label: 'Merge' },
  { key: 'split', label: 'Split' },
  { key: 'image', label: 'PDF → Image' },
]

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

const btn =
  'inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:cursor-not-allowed disabled:opacity-40'
const btnPrimary =
  'inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-accent px-3.5 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40'
const panel = 'rounded-2xl border border-line bg-panel'
const panelHead = 'flex min-h-11 items-center justify-between gap-2 border-b border-line px-4 py-2'
const eyebrow = 'text-[11px] font-medium uppercase tracking-[0.12em] text-faint'
const iconBtn =
  'grid size-8 shrink-0 place-items-center rounded-lg border border-line text-[13px] text-muted transition-colors hover:border-line-strong hover:text-fg disabled:cursor-not-allowed disabled:opacity-30'

function ErrorBox({ message }: { message: string }) {
  if (!message) return null
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-500/[0.08] p-3 text-[12px] leading-5 text-red-300">
      {message}
    </div>
  )
}

function DropZone({
  label,
  hint,
  multiple,
  onFiles,
  compact,
}: {
  label: string
  hint: string
  multiple?: boolean
  onFiles: (files: File[]) => void
  compact?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const files = Array.from(event.dataTransfer.files).filter((file) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf')
        if (files.length > 0) onFiles(files)
      }}
      className={cx(
        'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center transition-colors',
        compact ? 'p-4' : 'p-8',
        over ? 'border-accent/60 bg-accent/[0.06]' : 'border-line-strong bg-black/20',
      )}
    >
      <p className="text-[13px] text-muted">{label}</p>
      <p className="text-[11px] leading-5 text-faint">{hint}</p>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple={multiple}
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) onFiles(files)
        }}
      />
      <button type="button" className={btn} onClick={() => inputRef.current?.click()}>
        Choose PDF{multiple ? 's' : ''}
      </button>
    </div>
  )
}

// ---- Merge ----

type MergeItem = { id: string; name: string; size: number; bytes: Uint8Array; pages: number }

function MergeTool() {
  const [items, setItems] = useState<MergeItem[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const addFiles = useCallback(async (files: File[]) => {
    setError('')
    const added: MergeItem[] = []
    const errors: string[] = []
    for (const file of files) {
      try {
        const bytes = await readBytes(file)
        const pages = await countPages(bytes)
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          name: file.name,
          size: file.size,
          bytes,
          pages,
        })
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof Error ? err.message : 'Could not read this PDF.'}`)
      }
    }
    if (added.length > 0) setItems((current) => [...current, ...added])
    if (errors.length > 0) setError(errors.join(' '))
  }, [])

  const move = (index: number, delta: number) => {
    setItems((current) => {
      const target = index + delta
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const totalPages = items.reduce((sum, item) => sum + item.pages, 0)

  const merge = async () => {
    if (items.length < 2) return
    setBusy(true)
    setError('')
    try {
      const bytes = await mergePdfs(items)
      downloadBlob(new Blob([bytes.slice()], { type: 'application/pdf' }), 'merged.pdf')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not merge these PDFs.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
      <section className={panel}>
        <div className={panelHead}>
          <span className={eyebrow}>Merge PDFs</span>
          {items.length > 0 && (
            <button type="button" className={btn} onClick={() => setItems([])}>
              Clear all
            </button>
          )}
        </div>
        <div className="space-y-3 p-4">
          <DropZone
            label="Drop PDF files here, or choose them"
            hint="Add two or more PDFs, then set the order."
            multiple
            onFiles={addFiles}
          />
          <ErrorBox message={error} />
          {items.length === 0 ? (
            <p className="text-[11px] leading-5 text-faint">No files added yet.</p>
          ) : (
            <ol className="space-y-2">
              {items.map((item, index) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 rounded-xl border border-line bg-black/20 px-3 py-2.5"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-muted">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-fg">{item.name}</p>
                    <p className="text-[11px] text-faint">
                      {item.pages} page{item.pages === 1 ? '' : 's'} · {formatBytes(item.size)}
                    </p>
                  </div>
                  <button type="button" className={iconBtn} aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    aria-label="Move down"
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    aria-label="Remove"
                    onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <aside className={cx(panel, 'self-start')}>
        <div className={panelHead}>
          <span className={eyebrow}>Summary</span>
        </div>
        <div className="space-y-4 p-4">
          <dl className="grid grid-cols-2 gap-3 text-[12px]">
            <div className="rounded-xl border border-line bg-black/20 p-3">
              <dt className="text-[11px] text-faint">Files</dt>
              <dd className="mt-0.5 text-[18px] font-semibold text-fg">{items.length}</dd>
            </div>
            <div className="rounded-xl border border-line bg-black/20 p-3">
              <dt className="text-[11px] text-faint">Pages</dt>
              <dd className="mt-0.5 text-[18px] font-semibold text-fg">{totalPages}</dd>
            </div>
          </dl>
          <button type="button" className={cx(btnPrimary, 'w-full')} disabled={items.length < 2 || busy} onClick={merge}>
            {busy ? 'Merging…' : 'Merge PDF'}
          </button>
          <p className="text-[11px] leading-5 text-faint">
            {items.length < 2 ? 'Add at least two PDFs to merge.' : 'Pages are joined in the order above.'} All work
            happens on this device.
          </p>
        </div>
      </aside>
    </div>
  )
}

// ---- Split ----

function SplitTool() {
  const [file, setFile] = useState<{ name: string; size: number; bytes: Uint8Array; pages: number } | null>(null)
  const [range, setRange] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (files: File[]) => {
    const target = files[0]
    if (!target) return
    setError('')
    try {
      const bytes = await readBytes(target)
      const pages = await countPages(bytes)
      setFile({ name: target.name, size: target.size, bytes, pages })
      setRange('')
    } catch (err) {
      setFile(null)
      setError(err instanceof Error ? err.message : 'Could not read this PDF.')
    }
  }, [])

  const parsed = useMemo(() => (file ? parseRanges(range, file.pages) : { pages: [], error: '' }), [file, range])

  const extract = async () => {
    if (!file || parsed.error || parsed.pages.length === 0) return
    setBusy(true)
    setError('')
    try {
      const bytes = await extractPages(file.bytes, parsed.pages)
      downloadBlob(new Blob([bytes.slice()], { type: 'application/pdf' }), `${baseName(file.name)}-pages.pdf`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not extract these pages.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
      <section className={panel}>
        <div className={panelHead}>
          <span className={eyebrow}>Split PDF</span>
          {file && (
            <button type="button" className={btn} onClick={() => setFile(null)}>
              Remove
            </button>
          )}
        </div>
        <div className="space-y-3 p-4">
          {!file ? (
            <DropZone
              label="Drop one PDF here, or choose it"
              hint="Then pick the pages you want in a new PDF."
              onFiles={load}
            />
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-xl border border-line bg-black/20 px-3 py-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-muted">
                  PDF
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-fg">{file.name}</p>
                  <p className="text-[11px] text-faint">
                    {file.pages} page{file.pages === 1 ? '' : 's'} · {formatBytes(file.size)}
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-faint" htmlFor="split-range">
                  Pages to keep
                </label>
                <input
                  id="split-range"
                  value={range}
                  onChange={(event) => setRange(event.target.value)}
                  spellCheck={false}
                  placeholder="e.g. 1-3, 5, 8-10"
                  className="h-10 w-full rounded-lg border border-line bg-black/25 px-3 font-mono text-[13px] text-fg outline-none placeholder:text-faint focus:border-accent/50"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => setRange(`1-${file.pages}`)}>
                  All pages
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => setRange(Array.from({ length: file.pages }, (_, i) => i + 1).filter((n) => n % 2 === 1).join(','))}
                >
                  Odd pages
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => setRange(Array.from({ length: file.pages }, (_, i) => i + 1).filter((n) => n % 2 === 0).join(','))}
                >
                  Even pages
                </button>
                <button type="button" className={btn} onClick={() => setRange('')}>
                  Clear
                </button>
              </div>

              <ErrorBox message={parsed.error} />
              {!parsed.error && parsed.pages.length > 0 && (
                <p className="text-[11px] leading-5 text-faint">
                  {parsed.pages.length} page{parsed.pages.length === 1 ? '' : 's'} selected, in this order:{' '}
                  <span className="font-mono text-muted">
                    {parsed.pages.slice(0, 40).map((page) => page + 1).join(', ')}
                    {parsed.pages.length > 40 ? ' …' : ''}
                  </span>
                </p>
              )}
            </>
          )}
          <ErrorBox message={error} />
        </div>
      </section>

      <aside className={cx(panel, 'self-start')}>
        <div className={panelHead}>
          <span className={eyebrow}>New PDF</span>
        </div>
        <div className="space-y-4 p-4">
          <button
            type="button"
            className={cx(btnPrimary, 'w-full')}
            disabled={!file || !!parsed.error || parsed.pages.length === 0 || busy}
            onClick={extract}
          >
            {busy ? 'Extracting…' : 'Extract pages'}
          </button>
          <p className="text-[11px] leading-5 text-faint">
            Range examples: <span className="font-mono text-muted">1-3</span> (pages 1 to 3),{' '}
            <span className="font-mono text-muted">5</span> (page 5 only),{' '}
            <span className="font-mono text-muted">8-10, 2</span> (in that order). The original file is not changed.
          </p>
        </div>
      </aside>
    </div>
  )
}

// ---- PDF → Image ----

type RenderedPage = { page: number; url: string; blob: Blob; width: number; height: number }

const MAX_IMAGE_PAGES = 50

function ImageTool() {
  const [loaded, setLoaded] = useState<{ name: string; size: number; pdf: LoadedPdf } | null>(null)
  const [format, setFormat] = useState<'png' | 'jpg'>('png')
  const [scale, setScale] = useState(2)
  const [quality, setQuality] = useState(0.92)
  const [results, setResults] = useState<RenderedPage[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const resultsRef = useRef<RenderedPage[]>([])
  resultsRef.current = results

  const clearResults = useCallback(() => {
    for (const item of resultsRef.current) URL.revokeObjectURL(item.url)
    setResults([])
  }, [])

  const closePdf = useCallback(() => {
    setLoaded((current) => {
      if (current) void current.pdf.loadingTask.destroy()
      return null
    })
  }, [])

  useEffect(() => {
    return () => {
      for (const item of resultsRef.current) URL.revokeObjectURL(item.url)
    }
  }, [])

  const load = useCallback(
    async (files: File[]) => {
      const target = files[0]
      if (!target) return
      setError('')
      clearResults()
      setProgress('')
      try {
        const bytes = await readBytes(target)
        const pdf = await openPdfWithPdfJs(bytes)
        setLoaded((current) => {
          if (current) void current.pdf.loadingTask.destroy()
          return { name: target.name, size: target.size, pdf }
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not open this PDF.')
      }
    },
    [clearResults],
  )

  const convert = async () => {
    if (!loaded) return
    setBusy(true)
    setError('')
    clearResults()
    const doc = loaded.pdf.doc
    const total = Math.min(doc.numPages, MAX_IMAGE_PAGES)
    const output: RenderedPage[] = []
    try {
      for (let page = 1; page <= total; page += 1) {
        setProgress(`Rendering page ${page} of ${total}…`)
        const { canvas } = await renderPdfPage(doc, page, scale)
        const type = format === 'png' ? 'image/png' : 'image/jpeg'
        const blob = await canvasToBlob(canvas, type, format === 'jpg' ? quality : undefined)
        output.push({
          page,
          url: URL.createObjectURL(blob),
          blob,
          width: canvas.width,
          height: canvas.height,
        })
        canvas.width = 0
        canvas.height = 0
      }
      setResults(output)
    } catch (err) {
      for (const item of output) URL.revokeObjectURL(item.url)
      setError(err instanceof Error ? err.message : 'Could not render this PDF.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  const downloadOne = (item: RenderedPage) => {
    downloadBlob(item.blob, `${baseName(loaded?.name ?? 'page')}-page-${String(item.page).padStart(2, '0')}.${format}`)
  }

  const downloadAll = () => {
    if (!loaded || results.length === 0) return
    results.forEach((item, index) => {
      window.setTimeout(() => downloadOne(item), index * 250)
    })
  }

  const truncationNote = loaded && loaded.pdf.doc.numPages > MAX_IMAGE_PAGES

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
      <section className={panel}>
        <div className={panelHead}>
          <span className={eyebrow}>PDF → Image</span>
          {loaded && (
            <button
              type="button"
              className={btn}
              disabled={busy}
              onClick={() => {
                clearResults()
                closePdf()
              }}
            >
              Remove
            </button>
          )}
        </div>
        <div className="space-y-3 p-4">
          {!loaded ? (
            <DropZone
              label="Drop one PDF here, or choose it"
              hint="Each page becomes a PNG or JPG image."
              onFiles={load}
            />
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-xl border border-line bg-black/20 px-3 py-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-muted">
                  PDF
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-fg">{loaded.name}</p>
                  <p className="text-[11px] text-faint">
                    {loaded.pdf.doc.numPages} page{loaded.pdf.doc.numPages === 1 ? '' : 's'} · {formatBytes(loaded.size)}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Format</span>
                  <div className="flex gap-1 rounded-lg border border-line bg-black/25 p-1">
                    {(['png', 'jpg'] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setFormat(value)}
                        className={cx(
                          'h-8 flex-1 rounded-md text-[12px] font-medium transition-colors',
                          format === value ? 'bg-white/[0.1] text-fg' : 'text-muted hover:text-fg',
                        )}
                      >
                        {value === 'png' ? 'PNG' : 'JPG'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Quality</span>
                  <div className="flex gap-1 rounded-lg border border-line bg-black/25 p-1">
                    {[1, 2, 3].map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setScale(value)}
                        className={cx(
                          'h-8 flex-1 rounded-md text-[12px] font-medium transition-colors',
                          scale === value ? 'bg-white/[0.1] text-fg' : 'text-muted hover:text-fg',
                        )}
                      >
                        {value}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {format === 'jpg' && (
                <div>
                  <label className="mb-1.5 flex items-center justify-between text-[12px] text-muted" htmlFor="jpg-quality">
                    <span>JPG quality</span>
                    <span className="font-mono text-fg">{Math.round(quality * 100)}%</span>
                  </label>
                  <input
                    id="jpg-quality"
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.01}
                    value={quality}
                    onChange={(event) => setQuality(Number(event.target.value))}
                    className="w-full accent-[var(--color-accent)]"
                  />
                </div>
              )}

              <p className="text-[11px] leading-5 text-faint">
                2x is good for slides and screens. 3x is the sharpest and uses more memory. JPG files are smaller than
                PNG, but PNG keeps text sharper.
              </p>
              {truncationNote && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-[12px] leading-5 text-amber-200">
                  This PDF has {loaded.pdf.doc.numPages} pages. PDFKit converts the first {MAX_IMAGE_PAGES} pages at once.
                </p>
              )}
            </>
          )}
          <ErrorBox message={error} />
        </div>
      </section>

      <aside className={cx(panel, 'self-start')}>
        <div className={panelHead}>
          <span className={eyebrow}>Output</span>
          {results.length > 0 && <span className="text-[11px] text-faint">{results.length} images</span>}
        </div>
        <div className="space-y-4 p-4">
          <button type="button" className={cx(btnPrimary, 'w-full')} disabled={!loaded || busy} onClick={convert}>
            {busy ? 'Converting…' : 'Convert to images'}
          </button>
          {progress && <p className="text-[11px] text-muted">{progress}</p>}
          {results.length > 0 && (
            <>
              <button type="button" className={cx(btn, 'w-full')} onClick={downloadAll}>
                Download all ({results.length})
              </button>
              <p className="text-[11px] leading-5 text-faint">
                Some browsers ask to allow multiple downloads. If that happens, allow it, or save each page below.
              </p>
              <ul className="space-y-2">
                {results.map((item) => (
                  <li key={item.page} className="flex items-center gap-2 rounded-xl border border-line bg-black/20 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-fg">Page {item.page}</p>
                      <p className="text-[11px] text-faint">
                        {item.width}×{item.height} · {formatBytes(item.blob.size)}
                      </p>
                    </div>
                    <button type="button" className={btn} onClick={() => downloadOne(item)}>
                      Save
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!loaded && <p className="text-[11px] leading-5 text-faint">Add a PDF first.</p>}
        </div>
      </aside>
    </div>
  )
}

export default function App() {
  const [tool, setTool] = useState<ToolKey>('merge')

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent text-[13px] font-bold text-bg">P</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">PDFKit</span>
        </div>
        <nav className="flex items-center gap-1 overflow-x-auto">
          {TOOLS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTool(item.key)}
              aria-pressed={tool === item.key}
              className={cx(
                'h-8 shrink-0 rounded-lg px-3 text-[12px] font-medium transition-colors',
                tool === item.key ? 'bg-fg text-bg' : 'text-muted hover:bg-white/[0.06] hover:text-fg',
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 py-4 sm:px-6">
        <p className="mb-3 shrink-0 text-[12px] leading-5 text-muted">
          Merge, split and convert PDFs. Files stay on this device. Nothing is uploaded. No limits.
        </p>
        <div className="flex min-h-0 flex-1 flex-col pb-8">
          {tool === 'merge' && <MergeTool />}
          {tool === 'split' && <SplitTool />}
          {tool === 'image' && <ImageTool />}
        </div>
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
