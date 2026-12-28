import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { computePeaks, createAudioContext, decodeAudioFile, encodeMp3, encodeWav } from './lib/audio'

type Source = {
  name: string
  size: number
  duration: number
  sampleRate: number
  channels: number
  kind: 'video' | 'audio'
}

type Result = {
  url: string
  blob: Blob
  ext: 'mp3' | 'wav'
  size: number
  duration: number
  trimmed: boolean
}

type Format = 'mp3' | 'wav'

const btnBase =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const btnGhost = `${btnBase} border border-line text-muted hover:border-line-strong hover:text-fg`
const btnPrimary = `${btnBase} bg-accent font-semibold text-bg hover:opacity-90`

const selectBox =
  'h-10 w-full rounded-xl border border-line bg-black/25 px-3 text-[13px] text-fg outline-none focus:border-accent/50'

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds)
  const minutes = Math.floor(safe / 60)
  const rest = safe - minutes * 60
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function baseName(name: string): string {
  const trimmed = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim()
  return trimmed || 'audio'
}

export default function App() {
  const [source, setSource] = useState<Source | null>(null)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [format, setFormat] = useState<Format>('mp3')
  const [bitrate, setBitrate] = useState(192)
  const [peaks, setPeaks] = useState<number[]>([])

  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [playing, setPlaying] = useState(false)
  const [dragging, setDragging] = useState(false)

  const bufferRef = useRef<AudioBuffer | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const playSourceRef = useRef<AudioBufferSourceNode | null>(null)
  const resultUrlRef = useRef<string | null>(null)
  const loadIdRef = useRef(0)
  resultUrlRef.current = result?.url ?? null

  const stopPlayback = useCallback(() => {
    const current = playSourceRef.current
    playSourceRef.current = null
    if (current) {
      current.onended = null
      try {
        current.stop()
      } catch {
        // The source may have ended already.
      }
      try {
        current.disconnect()
      } catch {
        // Ignore.
      }
    }
    setPlaying(false)
  }, [])

  useEffect(() => {
    return () => {
      stopPlayback()
      loadIdRef.current += 1
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current)
      const ctx = audioCtxRef.current
      audioCtxRef.current = null
      if (ctx) void ctx.close().catch(() => {})
    }
  }, [stopPlayback])

  const dropResult = useCallback(() => {
    stopPlayback()
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    setProgress(0)
    setNote('')
  }, [stopPlayback])

  const acceptFile = async (file: File | null | undefined) => {
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    const looksLikeMedia =
      file.type.startsWith('video/') ||
      file.type.startsWith('audio/') ||
      /\.(mp4|mov|m4v|webm|mkv|ogv|mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name)
    if (!looksLikeMedia) {
      setError('Please pick a video or audio file (MP4, MOV, WebM, MP3, WAV…).')
      return
    }
    const loadId = loadIdRef.current + 1
    loadIdRef.current = loadId
    stopPlayback()
    dropResult()
    setError('')
    setSource(null)
    setPeaks([])
    bufferRef.current = null
    setLoading(true)
    try {
      const buffer = await decodeAudioFile(file)
      if (loadIdRef.current !== loadId) return
      bufferRef.current = buffer
      const duration = buffer.duration
      const kind: Source['kind'] = file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|ogv)$/i.test(file.name) ? 'video' : 'audio'
      setSource({
        name: file.name,
        size: file.size,
        duration,
        sampleRate: buffer.sampleRate,
        channels: buffer.numberOfChannels,
        kind,
      })
      setStart(0)
      setEnd(Number(duration.toFixed(2)))
      setPeaks(computePeaks(buffer, 140))
    } catch (err) {
      if (loadIdRef.current !== loadId) return
      setError(err instanceof Error ? err.message : 'Could not read this file.')
    } finally {
      if (loadIdRef.current === loadId) setLoading(false)
    }
  }

  // Draw the waveform and highlight the selected range.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const width = 1000
    const height = 120
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    if (!source || peaks.length === 0 || source.duration <= 0) return

    const startX = (Math.min(start, end) / source.duration) * width
    const endX = (Math.max(start, end) / source.duration) * width
    const gap = 2
    const barWidth = (width - gap * (peaks.length - 1)) / peaks.length
    peaks.forEach((peak, index) => {
      const x = index * (barWidth + gap)
      const sampleCenter = x + barWidth / 2
      const selected = sampleCenter >= startX && sampleCenter <= endX
      const barHeight = Math.max(2, peak * (height - 8))
      ctx.fillStyle = selected ? '#22d3ee' : 'rgb(255 255 255 / 0.18)'
      ctx.beginPath()
      ctx.roundRect(x, (height - barHeight) / 2, barWidth, barHeight, barWidth / 2)
      ctx.fill()
    })
  }, [peaks, start, end, source])

  const selectedDuration = Math.max(0, end - start)
  const isTrimmed = source ? start > 0.01 || end < source.duration - 0.01 : false

  const playSelection = async () => {
    const buffer = bufferRef.current
    if (!buffer || !source) return
    if (playing) {
      stopPlayback()
      return
    }
    let ctx = audioCtxRef.current
    if (!ctx || ctx.state === 'closed') {
      const created = createAudioContext()
      if (!created) {
        setError('Audio playback is not supported in this browser.')
        return
      }
      audioCtxRef.current = created
      ctx = created
    }
    try {
      await ctx.resume()
    } catch {
      // Ignore; start() may still work.
    }
    stopPlayback()
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.connect(ctx.destination)
    node.onended = () => {
      if (playSourceRef.current === node) playSourceRef.current = null
      setPlaying(false)
    }
    const duration = Math.max(0.05, end - start)
    node.start(0, Math.max(0, start), duration)
    playSourceRef.current = node
    setPlaying(true)
  }

  const extract = async () => {
    const buffer = bufferRef.current
    if (!buffer || !source || busy) return
    if (loading) return
    const s = Math.max(0, Math.min(start, end))
    const e = Math.min(buffer.duration, Math.max(end, s + 0.05))
    if (e - s <= 0.02) {
      setError('Pick a longer range (at least 0.1 seconds).')
      return
    }
    stopPlayback()
    setError('')
    setBusy(true)
    setProgress(0)
    setNote(format === 'mp3' ? 'Encoding MP3…' : 'Writing WAV…')
    dropResult()
    setBusy(true)
    setNote(format === 'mp3' ? 'Encoding MP3…' : 'Writing WAV…')
    try {
      // Let the UI paint before the synchronous WAV work starts.
      await new Promise((resolve) => window.setTimeout(resolve, 30))
      const blob =
        format === 'wav' ? encodeWav(buffer, s, e) : await encodeMp3(buffer, s, e, bitrate, (value) => setProgress(value))
      const url = URL.createObjectURL(blob)
      setResult({
        url,
        blob,
        ext: format,
        size: blob.size,
        duration: e - s,
        trimmed: s > 0.01 || e < buffer.duration - 0.01,
      })
      setProgress(1)
      setNote('')
    } catch (err) {
      setNote('')
      setError(`Could not make the audio: ${err instanceof Error ? err.message : 'unknown error'}`)
    } finally {
      setBusy(false)
    }
  }

  const chosenMime = format === 'mp3' ? 'audio/mpeg' : 'audio/wav'
  const outputName = useMemo(() => {
    if (!source) return `audio.${format}`
    return `${baseName(source.name)}-${isTrimmed ? 'cut' : 'audio'}.${format}`
  }, [source, format, isTrimmed])

  const idle = !source && !loading

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="flex items-end gap-[2px]">
              <span className="h-1.5 w-[3px] rounded-full bg-bg" />
              <span className="h-3.5 w-[3px] rounded-full bg-bg" />
              <span className="h-2.5 w-[3px] rounded-full bg-bg" />
            </span>
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">AudioExtract</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">100% local</span>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Take the sound out of any video
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Drop an MP4, MOV or WebM file and save its audio as MP3 or WAV. You can also cut just the part you need. The
            file stays on this device. Nothing is uploaded.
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
            accept="video/*,audio/*,.mp4,.mov,.m4v,.webm,.mkv,.mp3,.wav,.m4a,.aac,.ogg,.flac"
            className="hidden"
            onChange={(event) => void acceptFile(event.target.files?.[0])}
          />

          {idle && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-black/20 px-4 py-10 text-center">
              <p className="text-[14px] font-medium">Drop a video here</p>
              <p className="max-w-md text-[12px] leading-5 text-muted">
                MP4, MOV, WebM or M4V. Audio files like MP3 and WAV work too. The sound is found automatically.
              </p>
              <button type="button" className={btnPrimary} onClick={() => fileInputRef.current?.click()}>
                Choose a video
              </button>
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-black/20 px-4 py-10 text-center">
              <p className="text-[13px] font-medium">Reading the audio…</p>
              <p className="text-[12px] text-muted">Long videos can take a few seconds.</p>
            </div>
          )}

          {source && !loading && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{source.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {source.kind === 'video' ? 'Video' : 'Audio'} · {formatTime(source.duration)} ·{' '}
                    {source.sampleRate.toLocaleString()} Hz ·{' '}
                    {source.channels === 1 ? 'mono' : source.channels === 2 ? 'stereo' : `${source.channels} channels`} ·{' '}
                    {formatBytes(source.size)}
                  </p>
                </div>
                <button type="button" className={btnGhost} onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  Change file
                </button>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-line bg-black/20 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Waveform</span>
                  <span className="font-mono text-[12px] text-fg">
                    {formatTime(start)} → {formatTime(end)}{' '}
                    <span className="text-muted">({selectedDuration.toFixed(1)}s)</span>
                  </span>
                </div>

                <div className="overflow-hidden rounded-lg bg-black/30">
                  <canvas ref={canvasRef} className="block h-20 w-full sm:h-24" aria-label="Audio waveform" />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                    <span>
                      Start <span className="font-mono text-muted">{formatTime(start)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={source.duration}
                      step={0.05}
                      value={start}
                      disabled={busy}
                      onChange={(event) => {
                        dropResult()
                        setStart(Math.min(Number(event.target.value), Math.max(0, end - 0.05)))
                      }}
                      className="w-full accent-[var(--color-accent)]"
                      aria-label="Start time"
                    />
                    <input
                      type="number"
                      min={0}
                      max={end}
                      step={0.1}
                      value={Number(start.toFixed(2))}
                      disabled={busy}
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        if (!Number.isFinite(value)) return
                        dropResult()
                        setStart(Math.max(0, Math.min(value, Math.max(0, end - 0.05))))
                      }}
                      className="h-8 w-24 rounded-lg border border-line bg-black/25 px-2 font-mono text-[12px] text-fg outline-none focus:border-accent/50"
                      aria-label="Start seconds"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                    <span>
                      End <span className="font-mono text-muted">{formatTime(end)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={source.duration}
                      step={0.05}
                      value={end}
                      disabled={busy}
                      onChange={(event) => {
                        dropResult()
                        setEnd(Math.max(Number(event.target.value), Math.min(source.duration, start + 0.05)))
                      }}
                      className="w-full accent-[var(--color-accent)]"
                      aria-label="End time"
                    />
                    <input
                      type="number"
                      min={start}
                      max={source.duration}
                      step={0.1}
                      value={Number(end.toFixed(2))}
                      disabled={busy}
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        if (!Number.isFinite(value)) return
                        dropResult()
                        setEnd(Math.min(source.duration, Math.max(value, Math.min(source.duration, start + 0.05))))
                      }}
                      className="h-8 w-24 rounded-lg border border-line bg-black/25 px-2 font-mono text-[12px] text-fg outline-none focus:border-accent/50"
                      aria-label="End seconds"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={btnGhost} onClick={() => void playSelection()} disabled={busy}>
                    {playing ? 'Stop preview' : 'Preview sound'}
                  </button>
                  <button
                    type="button"
                    className="h-10 shrink-0 rounded-xl border border-line px-3 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40"
                    disabled={busy}
                    onClick={() => {
                      stopPlayback()
                      dropResult()
                      setStart(0)
                      setEnd(Number(source.duration.toFixed(2)))
                    }}
                  >
                    Use full audio
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                  <span>Save as</span>
                  <select
                    value={format}
                    onChange={(event) => {
                      dropResult()
                      setFormat(event.target.value as Format)
                    }}
                    disabled={busy}
                    className={selectBox}
                  >
                    <option value="mp3">MP3 (small file)</option>
                    <option value="wav">WAV (no quality loss)</option>
                  </select>
                </label>
                {format === 'mp3' ? (
                  <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                    <span>MP3 quality</span>
                    <select
                      value={bitrate}
                      onChange={(event) => {
                        dropResult()
                        setBitrate(Number(event.target.value))
                      }}
                      disabled={busy}
                      className={selectBox}
                    >
                      <option value={128}>128 kbps (standard)</option>
                      <option value={192}>192 kbps (good)</option>
                      <option value={320}>320 kbps (best)</option>
                    </select>
                  </label>
                ) : (
                  <div className="flex flex-col gap-1.5 text-[11px] text-faint">
                    <span>WAV quality</span>
                    <div className="flex h-10 items-center rounded-xl border border-line bg-black/25 px-3 text-[13px] text-muted">
                      16-bit PCM · {source.sampleRate.toLocaleString()} Hz
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={btnPrimary} onClick={() => void extract()} disabled={busy}>
                  {busy ? `Making ${format.toUpperCase()}… ${Math.round(progress * 100)}%` : `Extract ${format.toUpperCase()}`}
                </button>
                <span className="text-[11px] text-faint">Output: {chosenMime}</span>
              </div>

              {busy && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-150"
                    style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }}
                  />
                </div>
              )}
              {note && <p className="text-[12px] leading-5 text-muted">{note}</p>}

              {result && (
                <div className="flex flex-col gap-3 rounded-xl border border-line bg-black/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-medium uppercase tracking-[0.12em] text-faint">Your audio</p>
                    <p className="text-[12px] text-muted">
                      <span className="font-mono text-fg">{result.duration.toFixed(1)}s</span> · {formatBytes(result.size)} ·{' '}
                      {result.ext.toUpperCase()}
                      {result.trimmed ? ' · cut' : ''}
                    </p>
                  </div>
                  <audio src={result.url} controls className="w-full" />
                  <div className="flex flex-wrap items-center gap-2">
                    <a className={btnPrimary} href={result.url} download={outputName}>
                      Download .{result.ext}
                    </a>
                    <span className="text-[11px] text-faint">{outputName}</span>
                  </div>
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
          Tip: audio is read with your browser&apos;s built-in decoder. MP4, WebM, MP3 and WAV files work best. If a file
          fails, try another format or browser.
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
