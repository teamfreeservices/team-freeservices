import { useCallback, useEffect, useRef, useState } from 'react'

type Result = {
  url: string
  size: number
  width: number
  height: number
}

const btnBase =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const btnGhost = `${btnBase} border border-line text-muted hover:border-line-strong hover:text-fg`
const btnPrimary = `${btnBase} bg-accent font-semibold text-bg hover:opacity-90`

const checkerStyle = {
  backgroundColor: '#1b1d20',
  backgroundImage:
    'linear-gradient(45deg, #2a2d32 25%, transparent 25%), linear-gradient(-45deg, #2a2d32 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2d32 75%), linear-gradient(-45deg, transparent 75%, #2a2d32 75%)',
  backgroundSize: '20px 20px',
  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function baseName(name: string): string {
  const trimmed = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim()
  return trimmed || 'image'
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
  const [source, setSource] = useState<{ file: File; url: string; width: number; height: number } | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState<'loading' | 'processing' | ''>('')
  const [progress, setProgress] = useState(0)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const sourceUrlRef = useRef<string | null>(null)
  const resultUrlRef = useRef<string | null>(null)
  const runIdRef = useRef(0)
  sourceUrlRef.current = source?.url ?? null
  resultUrlRef.current = result?.url ?? null

  useEffect(() => {
    return () => {
      runIdRef.current += 1
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current)
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current)
    }
  }, [])

  const clearResult = useCallback(() => {
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    setProgress(0)
    setNote('')
    setPhase('')
  }, [])

  const acceptFile = async (file: File | null | undefined) => {
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name)) {
      setError('Please pick an image file (PNG, JPG or WebP).')
      return
    }
    runIdRef.current += 1
    setBusy(false)
    clearResult()
    setError('')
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
      if (busy) return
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

  const removeBackground = async () => {
    if (!source || busy) return
    const runId = runIdRef.current + 1
    runIdRef.current = runId
    clearResult()
    setError('')
    setBusy(true)
    setPhase('loading')
    setProgress(0)
    setNote('Loading the AI model…')
    try {
      const { removeBackground: run } = await import('@imgly/background-removal')
      if (runIdRef.current !== runId) return
      const blob = await run(source.file, {
        model: 'isnet_fp16',
        output: { format: 'image/png', quality: 1 },
        progress: (key, current, total) => {
          if (runIdRef.current !== runId) return
          const isCompute = key.startsWith('compute')
          setPhase(isCompute ? 'processing' : 'loading')
          setNote(isCompute ? 'Removing the background on this device…' : 'Loading the AI model…')
          if (total > 0) setProgress(Math.max(0, Math.min(1, current / total)))
        },
      })
      if (runIdRef.current !== runId) return
      const url = URL.createObjectURL(blob)
      const info = await loadImageInfo(url)
      if (runIdRef.current !== runId) {
        URL.revokeObjectURL(url)
        return
      }
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return { url, size: blob.size, width: info.width, height: info.height }
      })
      setProgress(1)
      setNote('')
      setPhase('')
    } catch (err) {
      if (runIdRef.current !== runId) return
      setError(
        `Could not remove the background: ${
          err instanceof Error ? err.message : 'unknown error'
        }. The AI model downloads from the internet on the first run. Check your connection and try again.`,
      )
      setPhase('')
      setNote('')
    } finally {
      if (runIdRef.current === runId) setBusy(false)
    }
  }

  const reset = () => {
    runIdRef.current += 1
    setBusy(false)
    clearResult()
    setError('')
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
  }

  const downloadName = source ? `${baseName(source.file.name)}-nobg.png` : 'nobg.png'

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="grid grid-cols-2 gap-[2px]">
              <span className="size-1.5 rounded-[2px] bg-bg" />
              <span className="size-1.5 rounded-[2px] bg-bg/40" />
              <span className="size-1.5 rounded-[2px] bg-bg/40" />
              <span className="size-1.5 rounded-[2px] bg-bg" />
            </span>
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">BgClear</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">100% local</span>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Remove the background from a photo
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Pick a picture with a person or an object. An AI model runs in your browser and saves a PNG with a clear
            background. No sign-up. Photos never leave this device.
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
            accept="image/*,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(event) => void acceptFile(event.target.files?.[0])}
          />

          {!source && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-black/20 px-4 py-12 text-center">
              <p className="text-[14px] font-medium">Drop a photo here</p>
              <p className="max-w-md text-[12px] leading-5 text-muted">
                PNG, JPG or WebP. You can also paste a screenshot with Ctrl+V. Works best with a clear subject, like a
                person, product or pet.
              </p>
              <button type="button" className={btnPrimary} onClick={() => fileInputRef.current?.click()}>
                Choose an image
              </button>
            </div>
          )}

          {source && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{source.file.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {source.width > 0 && source.height > 0 ? `${source.width}×${source.height} · ` : ''}
                    {formatBytes(source.file.size)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className={btnGhost}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                  >
                    Change image
                  </button>
                  <button type="button" className={btnGhost} onClick={reset} disabled={busy}>
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Original</span>
                  <div className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-line bg-black/30 p-2">
                    <img
                      src={source.url}
                      alt="Original"
                      className="max-h-[360px] w-auto max-w-full rounded-lg object-contain"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
                    Result{result ? ` · ${result.width}×${result.height}` : ''}
                  </span>
                  <div
                    className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-line p-2"
                    style={result ? checkerStyle : undefined}
                  >
                    {result ? (
                      <img
                        src={result.url}
                        alt="Background removed"
                        className="max-h-[360px] w-auto max-w-full rounded-lg object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                        {busy ? (
                          <>
                            <p className="text-[13px] font-medium">{note || 'Working…'}</p>
                            <div className="h-1.5 w-56 max-w-full overflow-hidden rounded-full bg-white/[0.08]">
                              <div
                                className="h-full rounded-full bg-accent transition-[width] duration-200"
                                style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-faint">
                              {phase === 'loading'
                                ? 'The first run downloads the model (about 40 MB). Later runs are much faster.'
                                : `Working on this device… ${Math.round(progress * 100)}%`}
                            </p>
                          </>
                        ) : (
                          <p className="text-[12px] text-faint">
                            The cut-out picture will appear here with a transparent background.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {!result && (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={btnPrimary} onClick={() => void removeBackground()} disabled={busy}>
                    {busy ? 'Removing background…' : 'Remove background'}
                  </button>
                  <span className="text-[11px] leading-5 text-faint">
                    Runs offline after the model is downloaded. Nothing is uploaded.
                  </span>
                </div>
              )}

              {result && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-black/20 p-3.5">
                  <a className={btnPrimary} href={result.url} download={downloadName}>
                    Download PNG
                  </a>
                  <span className="text-[12px] text-muted">
                    Transparent PNG · {formatBytes(result.size)}
                  </span>
                  <span className="text-[11px] text-faint">{downloadName}</span>
                </div>
              )}
            </>
          )}

          {error && (
            <p className="rounded-xl border border-accent/30 bg-accent/[0.08] px-3.5 py-2.5 text-[12px] leading-5 text-fg">
              {error}
            </p>
          )}
        </section>

        <p className="pb-6 text-[12px] leading-5 text-faint">
          Tip: the first run downloads the AI model, so give it a moment. After that it is cached and runs fully on this
          device. To get a cleaner cut, use a photo with one clear subject and a simple background.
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
