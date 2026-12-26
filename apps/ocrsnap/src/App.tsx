import { useEffect, useRef, useState } from 'react'

import { createWorker } from 'tesseract.js'

type OcrWorker = Awaited<ReturnType<typeof createWorker>>

type Source = {
  file: File
  url: string
  width: number
  height: number
}

const btnBase =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const btnGhost = `${btnBase} border border-line text-muted hover:border-line-strong hover:text-fg`
const btnPrimary = `${btnBase} bg-accent font-semibold text-bg hover:opacity-90`

const selectBox =
  'h-10 w-full rounded-xl border border-line bg-black/25 px-3 text-[13px] text-fg outline-none focus:border-accent/50'

const LANGUAGES = [
  { value: 'kor+eng', label: 'Korean + English' },
  { value: 'eng', label: 'English' },
  { value: 'kor', label: 'Korean' },
]

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function baseName(name: string): string {
  const trimmed = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim()
  return trimmed || 'ocrsnap'
}

function stageFor(status: string): string {
  if (status.includes('recognizing')) return 'Reading the text…'
  if (status.includes('language')) return 'Loading language data (first time only)…'
  if (status.includes('core')) return 'Loading the OCR engine…'
  if (status.includes('initializing')) return 'Starting the OCR engine…'
  return 'Starting…'
}

function loadImageInfo(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve({ width: 0, height: 0 })
    img.src = url
  })
}

export default function App() {
  const [source, setSource] = useState<Source | null>(null)
  const [language, setLanguage] = useState('kor+eng')
  const [result, setResult] = useState('')
  const [confidence, setConfidence] = useState<number | null>(null)
  const [emptyNote, setEmptyNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [copied, setCopied] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const workerRef = useRef<{ lang: string; worker: OcrWorker } | null>(null)
  const runIdRef = useRef(0)
  const sourceUrlRef = useRef<string | null>(null)
  sourceUrlRef.current = source?.url ?? null

  useEffect(() => {
    return () => {
      runIdRef.current += 1
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current)
      const current = workerRef.current
      workerRef.current = null
      if (current) void current.worker.terminate().catch(() => {})
    }
  }, [])

  const acceptFile = async (file: File | null | undefined) => {
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp)$/i.test(file.name)) {
      setError('Please pick an image file (PNG, JPG, WebP or BMP).')
      return
    }
    if (busy) return
    runIdRef.current += 1
    setError('')
    setResult('')
    setConfidence(null)
    setEmptyNote('')
    setProgress(0)
    setStage('')
    const url = URL.createObjectURL(file)
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return { file, url, width: 0, height: 0 }
    })
    const info = await loadImageInfo(url)
    setSource((prev) => (prev && prev.url === url ? { ...prev, ...info } : prev))
  }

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

  const runOcr = async () => {
    if (!source || busy) return
    const runId = runIdRef.current + 1
    runIdRef.current = runId
    setBusy(true)
    setError('')
    setEmptyNote('')
    setResult('')
    setConfidence(null)
    setProgress(0)
    setStage('Starting…')
    try {
      let current = workerRef.current
      if (!current || current.lang !== language) {
        if (current) {
          workerRef.current = null
          await current.worker.terminate().catch(() => {})
          if (runIdRef.current !== runId) return
        }
        const worker = await createWorker(language, 1, {
          logger: (message) => {
            if (runIdRef.current !== runId) return
            if (message.status) setStage(stageFor(message.status))
            if (typeof message.progress === 'number') setProgress(Math.max(0, Math.min(1, message.progress)))
          },
        })
        if (runIdRef.current !== runId) {
          void worker.terminate().catch(() => {})
          return
        }
        current = { lang: language, worker }
        workerRef.current = current
      }
      setStage('Reading the text…')
      setProgress(0)
      const { data } = await current.worker.recognize(source.file)
      if (runIdRef.current !== runId) return
      const text = data.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
      setResult(text)
      setConfidence(typeof data.confidence === 'number' ? data.confidence : null)
      if (!text) setEmptyNote('No text was found in this image. Try a sharper image or a different language.')
      setProgress(1)
      setStage('')
    } catch (err) {
      if (runIdRef.current !== runId) return
      const current = workerRef.current
      workerRef.current = null
      if (current) void current.worker.terminate().catch(() => {})
      setStage('')
      setError(
        `Text extraction failed: ${err instanceof Error ? err.message : 'unknown error'}. The OCR engine loads from the internet the first time. Check your connection and try again.`,
      )
    } finally {
      if (runIdRef.current === runId) setBusy(false)
    }
  }

  const reset = () => {
    runIdRef.current += 1
    setBusy(false)
    setResult('')
    setConfidence(null)
    setEmptyNote('')
    setError('')
    setStage('')
    setProgress(0)
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
  }

  const copyText = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      // Clipboard can be blocked; the text stays selectable.
    }
  }

  const downloadText = () => {
    if (!result) return
    const blob = new Blob([result], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${source ? baseName(source.file.name) : 'ocrsnap'}.txt`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const hasResult = result.length > 0 || confidence !== null

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="flex flex-col gap-[2px]">
              <span className="h-[3px] w-3.5 rounded-full bg-bg" />
              <span className="h-[3px] w-2.5 rounded-full bg-bg" />
            </span>
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">OCRSnap</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">100% local</span>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Copy the text out of any image
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Drop a screenshot or a photo. The text inside it becomes normal, copyable text. Korean and English are
            supported. The picture stays on this device. Nothing is uploaded.
          </p>
        </div>

        <section
          className={`flex flex-col gap-4 rounded-2xl border bg-panel p-4 transition-colors sm:p-5 ${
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
            accept="image/*,.png,.jpg,.jpeg,.webp,.bmp"
            className="hidden"
            onChange={(event) => void acceptFile(event.target.files?.[0])}
          />

          {!source && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-black/20 px-4 py-12 text-center">
              <p className="text-[14px] font-medium">Drop an image here</p>
              <p className="max-w-md text-[12px] leading-5 text-muted">
                PNG, JPG, WebP or BMP. You can also paste a screenshot with Ctrl+V. Clear, straight text gives the best
                result.
              </p>
              <button type="button" className={btnPrimary} onClick={() => fileInputRef.current?.click()}>
                Choose an image
              </button>
            </div>
          )}

          {source && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{source.file.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {source.width > 0 && source.height > 0 ? `${source.width}×${source.height} · ` : ''}
                    {formatBytes(source.file.size)}
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                    <span>Language</span>
                    <select
                      value={language}
                      onChange={(event) => setLanguage(event.target.value)}
                      disabled={busy}
                      className={`${selectBox} w-[190px]`}
                    >
                      {LANGUAGES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className={btnGhost}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                  >
                    Change
                  </button>
                  <button type="button" className={btnGhost} onClick={reset} disabled={busy}>
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="flex flex-col gap-3">
                  <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-xl border border-line bg-black/30 p-2">
                    <img
                      src={source.url}
                      alt="Image to read"
                      className="max-h-[420px] w-auto max-w-full rounded-lg object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnPrimary} onClick={() => void runOcr()} disabled={busy}>
                      {busy ? 'Reading…' : result ? 'Read again' : 'Extract text'}
                    </button>
                    <span className="text-[11px] leading-5 text-faint">
                      Engine and language data load from the internet once, then are cached.
                    </span>
                  </div>
                  {busy && (
                    <div className="flex flex-col gap-1.5">
                      <p className="text-[12px] text-muted">{stage || 'Working…'}</p>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-accent transition-[width] duration-150"
                          style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Text</span>
                    {confidence !== null && (
                      <span className="text-[11px] text-faint">
                        Confidence <span className="text-muted">{Math.round(confidence)}%</span>
                      </span>
                    )}
                  </div>
                  <textarea
                    value={result}
                    onChange={(event) => setResult(event.target.value)}
                    placeholder="The text from your image will appear here. You can edit it before copying."
                    spellCheck={false}
                    className="min-h-[280px] flex-1 resize-y rounded-xl border border-line bg-black/25 p-3 text-[13px] leading-6 text-fg outline-none placeholder:text-faint focus:border-accent/50"
                  />
                  {emptyNote && <p className="text-[12px] leading-5 text-muted">{emptyNote}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnGhost} onClick={() => void copyText()} disabled={!result}>
                      {copied ? 'Copied' : 'Copy text'}
                    </button>
                    <button type="button" className={btnGhost} onClick={downloadText} disabled={!result}>
                      Download .txt
                    </button>
                    {hasResult && (
                      <button
                        type="button"
                        className="h-10 shrink-0 rounded-xl px-3 text-[12px] text-muted transition-colors hover:text-fg disabled:opacity-40"
                        onClick={() => {
                          setResult('')
                          setConfidence(null)
                          setEmptyNote('')
                        }}
                      >
                        Clear text
                      </button>
                    )}
                    {result && <span className="text-[11px] text-faint">{result.length} characters</span>}
                  </div>
                </div>
              </div>
            </>
          )}

          {error && (
            <p className="rounded-xl border border-accent/30 bg-accent/[0.08] px-3.5 py-2.5 text-[12px] leading-5 text-fg">
              {error}
            </p>
          )}
        </section>

        <p className="pb-6 text-[12px] leading-5 text-faint">
          Tip: straight screenshots give the best results. For photos, crop closer to the text first. OCR can make small
          mistakes on blurry text, handwriting or fancy fonts.
        </p>
      </main>

      <span className="pointer-events-none fixed bottom-2 right-3 z-40 text-[10px] font-medium uppercase tracking-[0.12em] text-faint/80">
        Team FREESERVICES
      </span>
    </div>
  )
}
