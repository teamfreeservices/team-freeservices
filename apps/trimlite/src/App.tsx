import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { encodeGif } from './lib/gif'
import { encodeAnimatedWebp } from './lib/webp'

type Source = {
  name: string
  url: string
  size: number
  duration: number
  width: number
  height: number
}

type Result = {
  url: string
  blob: Blob
  size: number
  ext: 'mp4' | 'webm'
  duration: number
  muted: boolean
  width: number
  height: number
  start: number
  end: number
}

type AnimResult = { url: string; size: number; duration: number; ext: 'gif' | 'webp' }

type Format = { mime: string; ext: 'mp4' | 'webm' }

type FormatPref = 'auto' | 'mp4' | 'webm'
type Quality = 'high' | 'medium' | 'low'

const QUALITY_BITRATE: Record<Quality, number> = {
  high: 8_000_000,
  medium: 4_000_000,
  low: 1_500_000,
}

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
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function waitForEvent(target: EventTarget, name: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      target.removeEventListener(name, finish)
      resolve()
    }
    target.addEventListener(name, finish)
    window.setTimeout(finish, timeoutMs)
  })
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - time) < 0.01 && video.readyState >= 2) {
      resolve()
      return
    }
    let done = false
    const finish = () => {
      if (done) return
      done = true
      video.removeEventListener('seeked', finish)
      resolve()
    }
    video.addEventListener('seeked', finish)
    window.setTimeout(finish, 2500)
    try {
      video.currentTime = time
    } catch {
      finish()
    }
  })
}

async function fixDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration
  // MediaRecorder WebM files often report Infinity until seeked to the end once.
  try {
    video.currentTime = 1e101
  } catch {
    // Ignore.
  }
  await waitForEvent(video, 'timeupdate', 1200)
  return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
}

function pickFormats(preferred: FormatPref, muted: boolean): Format[] {
  if (typeof MediaRecorder === 'undefined') return []
  const mp4: Format[] = muted
    ? [
        { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
      ]
    : [
        { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
        { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
      ]
  const webm: Format[] = muted
    ? [
        { mime: 'video/webm;codecs=vp9', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ]
    : [
        { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ]
  const order = preferred === 'webm' ? [...webm, ...mp4] : preferred === 'mp4' ? [...mp4, ...webm] : [...mp4, ...webm]
  return order.filter((candidate) => {
    try {
      return MediaRecorder.isTypeSupported(candidate.mime)
    } catch {
      return false
    }
  })
}

function makeHiddenVideo(url: string, muted: boolean): HTMLVideoElement {
  const video = document.createElement('video')
  video.src = url
  video.playsInline = true
  video.preload = 'auto'
  video.muted = muted
  video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none'
  document.body.appendChild(video)
  return video
}

function disposeVideo(video: HTMLVideoElement) {
  try {
    video.pause()
  } catch {
    // Ignore.
  }
  video.removeAttribute('src')
  try {
    video.load()
  } catch {
    // Ignore.
  }
  video.remove()
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof AudioContext !== 'undefined') return AudioContext
  const legacy = (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return legacy ?? null
}

export default function App() {
  const [source, setSource] = useState<Source | null>(null)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [muted, setMuted] = useState(false)
  const [scale, setScale] = useState(1)
  const [quality, setQuality] = useState<Quality>('high')
  const [formatPref, setFormatPref] = useState<FormatPref>('auto')

  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [exportNote, setExportNote] = useState('')
  const [error, setError] = useState('')

  const [result, setResult] = useState<Result | null>(null)
  const [gifBusy, setGifBusy] = useState(false)
  const [gifProgress, setGifProgress] = useState('')
  const [gifResult, setGifResult] = useState<AnimResult | null>(null)
  const [dragging, setDragging] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewRafRef = useRef(0)
  const previewingRef = useRef(false)
  const cancelRef = useRef<(() => void) | null>(null)
  const sourceUrlRef = useRef<string | null>(null)
  const resultUrlRef = useRef<string | null>(null)
  const gifUrlRef = useRef<string | null>(null)

  sourceUrlRef.current = source?.url ?? null
  resultUrlRef.current = result?.url ?? null
  gifUrlRef.current = gifResult?.url ?? null

  const stopPreview = useCallback(() => {
    if (previewRafRef.current) {
      cancelAnimationFrame(previewRafRef.current)
      previewRafRef.current = 0
    }
    previewingRef.current = false
  }, [])

  useEffect(() => {
    return () => {
      stopPreview()
      cancelRef.current?.()
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current)
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current)
      if (gifUrlRef.current) URL.revokeObjectURL(gifUrlRef.current)
    }
  }, [stopPreview])

  const clearOutputs = useCallback(() => {
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    setGifResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    setGifProgress('')
    setProgress(0)
    setExportNote('')
    setError('')
  }, [])

  const acceptFile = (file: File | null | undefined) => {
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (!file.type.startsWith('video/') && !/\.(webm|mp4|mov|m4v|ogv|mkv)$/i.test(file.name)) {
      setError('Please pick a video file (WebM, MP4, MOV…).')
      return
    }
    stopPreview()
    cancelRef.current?.()
    if (source) URL.revokeObjectURL(source.url)
    clearOutputs()
    const url = URL.createObjectURL(file)
    setSource({ name: file.name, url, size: file.size, duration: 0, width: 0, height: 0 })
    setStart(0)
    setEnd(0)
    setCurrentTime(0)
  }

  const handleMeta = async () => {
    const video = videoRef.current
    if (!video || !source || source.duration > 0) return
    const duration = await fixDuration(video)
    if (!duration) {
      setError('Could not read the video length. Try another file (WebM or MP4).')
      return
    }
    try {
      video.currentTime = 0
    } catch {
      // Ignore.
    }
    const width = video.videoWidth
    const height = video.videoHeight
    setSource((prev) => (prev ? { ...prev, duration, width, height } : prev))
    setStart(0)
    setEnd(Number(duration.toFixed(2)))
    setCurrentTime(0)
  }

  const playCut = async () => {
    const video = videoRef.current
    if (!video || !source) return
    stopPreview()
    video.pause()
    await seekTo(video, start)
    previewingRef.current = true
    void video.play().catch(() => {
      previewingRef.current = false
    })
    const tick = () => {
      const active = videoRef.current
      if (!active || !previewingRef.current) return
      if (active.currentTime >= end - 0.01) {
        active.pause()
        previewingRef.current = false
        previewRafRef.current = 0
        return
      }
      previewRafRef.current = requestAnimationFrame(tick)
    }
    previewRafRef.current = requestAnimationFrame(tick)
  }

  const exportClip = async () => {
    if (!source || busy || !videoRef.current) return
    if (!source.duration || !source.width || !source.height) {
      setError('The video is still loading. Try again in a moment.')
      return
    }
    const s = Math.max(0, Math.min(start, end))
    const e = Math.min(source.duration, Math.max(end, s + 0.05))
    const durationSec = e - s
    if (durationSec <= 0.02) {
      setError('Pick a longer range (at least 0.1 seconds).')
      return
    }

    stopPreview()
    videoRef.current.pause()
    clearOutputs()

    const format = pickFormats(formatPref, muted)[0]
    if (!format) {
      setError('This browser cannot save the trimmed video. Use Chrome, Edge, Firefox or Safari on a computer.')
      return
    }
    setBusy(true)
    setProgress(0)
    setExportNote(`Exporting as ${format.ext.toUpperCase()} (${format.mime}). Playback runs in real time, so this takes about ${durationSec.toFixed(1)}s.`)

    const outW = Math.max(2, Math.round((source.width * scale) / 2) * 2)
    const outH = Math.max(2, Math.round((source.height * scale) / 2) * 2)

    const hidden = makeHiddenVideo(source.url, muted)
    const canvas = document.createElement('canvas')
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      disposeVideo(hidden)
      setBusy(false)
      setExportNote('')
      setError('Canvas is not available in this browser.')
      return
    }

    let stream: MediaStream | null = null
    let audioCtx: AudioContext | null = null
    let raf = 0
    let stopTimer = 0
    let finished = false
    let cancelled = false
    const chunks: Blob[] = []
    let rec: MediaRecorder | null = null

    const cleanup = () => {
      if (raf) cancelAnimationFrame(raf)
      if (stopTimer) window.clearTimeout(stopTimer)
      if (stream) {
        for (const track of stream.getTracks()) track.stop()
      }
      stream = null
      disposeVideo(hidden)
      if (audioCtx) {
        const ctxToClose = audioCtx
        audioCtx = null
        void ctxToClose.close().catch(() => {})
      }
      cancelRef.current = null
    }

    let finish = () => {}

    try {
      await waitForEvent(hidden, 'loadedmetadata', 5000)
      if (!Number.isFinite(hidden.duration) || hidden.duration <= 0) await fixDuration(hidden)
      await seekTo(hidden, s)
      ctx.drawImage(hidden, 0, 0, outW, outH)
    } catch {
      cleanup()
      setBusy(false)
      setExportNote('')
      setError('Could not read this video. Try another file.')
      return
    }

    stream = canvas.captureStream(30)

    if (!muted) {
      try {
        const Ctor = getAudioContextCtor()
        if (Ctor) {
          audioCtx = new Ctor()
          await audioCtx.resume().catch(() => {})
          const sourceNode = audioCtx.createMediaElementSource(hidden)
          const dest = audioCtx.createMediaStreamDestination()
          sourceNode.connect(dest)
          for (const track of dest.stream.getAudioTracks()) stream.addTrack(track)
        } else {
          setExportNote('Audio is not supported in this browser. The cut will have no sound.')
        }
      } catch {
        setExportNote('Could not capture audio. The cut will have no sound.')
      }
    }

    try {
      const options: MediaRecorderOptions = {
        mimeType: format.mime,
        videoBitsPerSecond: QUALITY_BITRATE[quality],
      }
      if (!muted) options.audioBitsPerSecond = 128_000
      rec = new MediaRecorder(stream, options)
    } catch {
      cleanup()
      setBusy(false)
      setExportNote('')
      setError('This browser could not start the export. Try another format or browser.')
      return
    }

    const activeRecorder = rec

    activeRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data)
    }
    activeRecorder.onerror = () => {
      cancelled = true
      finish()
    }
    activeRecorder.onstop = () => {
      const wasCancelled = cancelled
      const actualMime = activeRecorder.mimeType || format.mime
      cleanup()
      setBusy(false)
      setProgress(0)
      if (wasCancelled && chunks.length === 0) {
        setExportNote('')
        setError('Export cancelled.')
        return
      }
      if (chunks.length === 0) {
        setExportNote('')
        setError('Export failed: no video data was recorded.')
        return
      }
      const blob = new Blob(chunks, { type: actualMime })
      const url = URL.createObjectURL(blob)
      setResult({
        url,
        blob,
        size: blob.size,
        ext: format.ext,
        duration: durationSec,
        muted,
        width: outW,
        height: outH,
        start: s,
        end: e,
      })
      setExportNote(wasCancelled ? 'Export stopped early.' : '')
    }

    finish = () => {
      if (finished) return
      finished = true
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      try {
        hidden.pause()
      } catch {
        // Ignore.
      }
      window.setTimeout(() => {
        try {
          if (activeRecorder.state !== 'inactive') activeRecorder.stop()
        } catch {
          // Ignore.
        }
      }, 250)
    }

    cancelRef.current = () => {
      cancelled = true
      try {
        hidden.pause()
      } catch {
        // Ignore.
      }
      finish()
    }

    const tick = () => {
      if (cancelled) {
        finish()
        return
      }
      try {
        ctx.drawImage(hidden, 0, 0, outW, outH)
      } catch {
        // Ignore a single bad frame.
      }
      const elapsed = hidden.currentTime - s
      setProgress(Math.max(0, Math.min(1, elapsed / durationSec)))
      if (hidden.ended || hidden.currentTime >= e - 0.005) {
        finish()
        return
      }
      raf = requestAnimationFrame(tick)
    }

    hidden.addEventListener('ended', finish)
    activeRecorder.start(200)
    stopTimer = window.setTimeout(finish, Math.ceil(durationSec * 1000) + 8000)
    raf = requestAnimationFrame(tick)
    try {
      await hidden.play()
    } catch {
      cancelled = true
      finish()
    }
  }

  const cancelExport = () => {
    cancelRef.current?.()
  }

  const exportAnimation = async (kind: 'gif' | 'webp') => {
    if (!source || !result || gifBusy) return
    setGifBusy(true)
    setGifProgress('Preparing…')
    setError('')
    try {
      const s = result.start
      const span = Math.min(result.end - result.start, 6)
      const fps = 10
      const totalFrames = Math.max(1, Math.round(span * fps))
      const scaleAnim = Math.min(1, 480 / source.width)
      const width = Math.max(2, Math.floor(source.width * scaleAnim))
      const height = Math.max(2, Math.floor(source.height * scaleAnim))

      const video = makeHiddenVideo(source.url, true)
      try {
        await waitForEvent(video, 'loadedmetadata', 5000)
        if (!Number.isFinite(video.duration) || video.duration <= 0) await fixDuration(video)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d', { willReadFrequently: kind === 'gif' })
        if (!ctx) throw new Error('Canvas is not available.')

        const frames: Uint8ClampedArray[] = []
        const webpFrames: Uint8Array[] = []
        for (let i = 0; i < totalFrames; i += 1) {
          setGifProgress(`Capturing frame ${i + 1} of ${totalFrames}…`)
          const time = Math.min(s + i / fps, Math.max(0, (Number.isFinite(video.duration) ? video.duration : result.end) - 0.001))
          await seekTo(video, time)
          ctx.drawImage(video, 0, 0, width, height)
          if (kind === 'gif') {
            frames.push(ctx.getImageData(0, 0, width, height).data)
          } else {
            const frameBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.8))
            if (!frameBlob) throw new Error('This browser cannot make WebP frames.')
            webpFrames.push(new Uint8Array(await frameBlob.arrayBuffer()))
          }
        }
        setGifProgress(kind === 'gif' ? 'Encoding GIF…' : 'Encoding WebP…')
        await new Promise((resolve) => window.setTimeout(resolve, 30))
        let blob: Blob
        if (kind === 'gif') {
          const bytes = encodeGif(frames, width, height, Math.round(100 / fps))
          blob = new Blob([bytes as BlobPart], { type: 'image/gif' })
        } else {
          const bytes = encodeAnimatedWebp(webpFrames, width, height, Math.round(1000 / fps))
          blob = new Blob([bytes as BlobPart], { type: 'image/webp' })
        }
        const url = URL.createObjectURL(blob)
        setGifResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url)
          return { url, size: blob.size, duration: span, ext: kind }
        })
      } finally {
        disposeVideo(video)
      }
    } catch (err) {
      setError(`${kind === 'gif' ? 'GIF' : 'WebP'} export failed: ${err instanceof Error ? err.message : 'unknown error'}`)
    } finally {
      setGifBusy(false)
      setGifProgress('')
    }
  }

  const chosenFormat = useMemo(() => pickFormats(formatPref, muted)[0] ?? null, [formatPref, muted])

  const selectedDuration = Math.max(0, end - start)
  const clipIdle = !source || !source.duration

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="h-1.5 w-4 rounded-full bg-bg" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">TrimLite</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">100% local</span>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Cut a video down to the part you want
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Pick a clip (for example from ClipRec), drag the start and end, then save it as MP4 or WebM, mute it, or make
            it smaller. Videos stay on this device. Nothing is uploaded.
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
            acceptFile(event.dataTransfer.files?.[0])
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.webm,.mp4,.mov,.m4v,.mkv"
            className="hidden"
            onChange={(event) => acceptFile(event.target.files?.[0])}
          />

          {!source && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong bg-black/20 px-4 py-10 text-center">
              <p className="text-[14px] font-medium">Drop a video here</p>
              <p className="max-w-md text-[12px] leading-5 text-muted">
                WebM, MP4 or MOV. Mostly short clips — long videos take longer to export because playback runs in real
                time.
              </p>
              <button type="button" className={btnPrimary} onClick={() => fileInputRef.current?.click()}>
                Choose a video
              </button>
            </div>
          )}

          {source && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{source.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {source.width > 0 && source.height > 0 ? `${source.width}×${source.height} · ` : ''}
                    {source.duration > 0 ? `${formatTime(source.duration)} · ` : ''}
                    {formatBytes(source.size)}
                  </p>
                </div>
                <button type="button" className={btnGhost} onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  Change video
                </button>
              </div>

              <div className="overflow-hidden rounded-xl border border-line bg-black">
                <video
                  ref={videoRef}
                  key={source.url}
                  src={source.url}
                  controls
                  playsInline
                  className="max-h-[360px] w-full bg-black object-contain"
                  onLoadedMetadata={() => void handleMeta()}
                  onTimeUpdate={(event) => {
                    const video = event.currentTarget
                    setCurrentTime(video.currentTime)
                    if (previewingRef.current && video.currentTime >= end - 0.01) {
                      video.pause()
                      stopPreview()
                    }
                  }}
                  onPause={() => {
                    stopPreview()
                  }}
                />
              </div>

              {clipIdle ? (
                <p className="text-[12px] text-muted">Reading the video…</p>
              ) : (
                <>
                  <div className="flex flex-col gap-3 rounded-xl border border-line bg-black/20 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Trim range</span>
                      <span className="font-mono text-[12px] text-fg">
                        {formatTime(start)} → {formatTime(end)}{' '}
                        <span className="text-muted">({selectedDuration.toFixed(1)}s)</span>
                      </span>
                    </div>

                    <div className="relative h-8 w-full overflow-hidden rounded-lg bg-white/[0.06]">
                      <div
                        className="absolute inset-y-0 border-x-2 border-accent bg-accent/25"
                        style={{
                          left: `${(start / source.duration) * 100}%`,
                          width: `${(selectedDuration / source.duration) * 100}%`,
                        }}
                      />
                      <div
                        className="pointer-events-none absolute inset-y-0 w-px bg-white/80"
                        style={{ left: `${Math.min(100, (currentTime / source.duration) * 100)}%` }}
                      />
                    </div>

                    <div className="@container">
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
                            onChange={(event) =>
                              setStart(Math.min(Number(event.target.value), Math.max(0, end - 0.05)))
                            }
                            className="w-full accent-[var(--color-accent)]"
                            aria-label="Start time"
                          />
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={end}
                              step={0.1}
                              value={Number(start.toFixed(2))}
                              disabled={busy}
                              onChange={(event) => {
                                const value = Number(event.target.value)
                                if (Number.isFinite(value)) setStart(Math.max(0, Math.min(value, Math.max(0, end - 0.05))))
                              }}
                              className="h-8 w-20 rounded-lg border border-line bg-black/25 px-2 font-mono text-[12px] text-fg outline-none focus:border-accent/50"
                            />
                            <button
                              type="button"
                              className="h-8 rounded-lg border border-line px-2.5 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40"
                              disabled={busy || currentTime >= end - 0.05}
                              onClick={() => setStart(Math.max(0, Math.min(currentTime, end - 0.05)))}
                            >
                              Set to current
                            </button>
                          </div>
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
                            onChange={(event) =>
                              setEnd(Math.max(Number(event.target.value), Math.min(source.duration, start + 0.05)))
                            }
                            className="w-full accent-[var(--color-accent)]"
                            aria-label="End time"
                          />
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={start}
                              max={source.duration}
                              step={0.1}
                              value={Number(end.toFixed(2))}
                              disabled={busy}
                              onChange={(event) => {
                                const value = Number(event.target.value)
                                if (Number.isFinite(value))
                                  setEnd(Math.min(source.duration, Math.max(value, Math.min(source.duration, start + 0.05))))
                              }}
                              className="h-8 w-20 rounded-lg border border-line bg-black/25 px-2 font-mono text-[12px] text-fg outline-none focus:border-accent/50"
                            />
                            <button
                              type="button"
                              className="h-8 rounded-lg border border-line px-2.5 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40"
                              disabled={busy || currentTime <= start + 0.05}
                              onClick={() =>
                                setEnd(Math.min(source.duration, Math.max(currentTime, start + 0.05)))
                              }
                            >
                              Set to current
                            </button>
                          </div>
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className={btnGhost} onClick={() => void playCut()} disabled={busy}>
                        Preview cut
                      </button>
                      <button
                        type="button"
                        className="h-10 shrink-0 rounded-xl border border-line px-3 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40"
                        disabled={busy}
                        onClick={() => {
                          const video = videoRef.current
                          if (!video) return
                          video.pause()
                          stopPreview()
                          void seekTo(video, 0)
                        }}
                      >
                        Back to start
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                      <span>Save as</span>
                      <select
                        value={formatPref}
                        onChange={(event) => setFormatPref(event.target.value as FormatPref)}
                        disabled={busy}
                        className={selectBox}
                      >
                        <option value="auto">Auto (MP4 if possible)</option>
                        <option value="webm">WebM</option>
                        <option value="mp4">MP4</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                      <span>Size</span>
                      <select
                        value={scale}
                        onChange={(event) => setScale(Number(event.target.value))}
                        disabled={busy}
                        className={selectBox}
                      >
                        <option value={1}>Original size</option>
                        <option value={0.75}>75% width</option>
                        <option value={0.5}>50% width</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1.5 text-[11px] text-faint">
                      <span>File size</span>
                      <select
                        value={quality}
                        onChange={(event) => setQuality(event.target.value as Quality)}
                        disabled={busy}
                        className={selectBox}
                      >
                        <option value="high">High quality</option>
                        <option value="medium">Smaller (4 Mbps)</option>
                        <option value="low">Smallest (1.5 Mbps)</option>
                      </select>
                    </label>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-muted">
                    <input
                      type="checkbox"
                      checked={muted}
                      onChange={(event) => setMuted(event.target.checked)}
                      disabled={busy}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                    Remove audio (mute the cut)
                  </label>

                  <p className="text-[11px] leading-5 text-faint">
                    Output:{' '}
                    <span className="text-muted">
                      {chosenFormat ? `${chosenFormat.ext.toUpperCase()} (${chosenFormat.mime})` : 'not supported in this browser'}
                    </span>
                    {formatPref === 'mp4' && chosenFormat?.ext !== 'mp4' && chosenFormat
                      ? ' — MP4 is not supported here, so WebM will be used.'
                      : ''}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={() => void exportClip()}
                      disabled={busy || !chosenFormat}
                    >
                      {busy ? `Exporting… ${Math.round(progress * 100)}%` : 'Export trimmed video'}
                    </button>
                    {busy && (
                      <button type="button" className={btnGhost} onClick={cancelExport}>
                        Cancel
                      </button>
                    )}
                  </div>

                  {busy && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-150"
                        style={{ width: `${Math.round(progress * 100)}%` }}
                      />
                    </div>
                  )}
                  {exportNote && <p className="text-[12px] leading-5 text-muted">{exportNote}</p>}
                </>
              )}

              {result && (
                <div className="flex flex-col gap-3 rounded-xl border border-line bg-black/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-medium uppercase tracking-[0.12em] text-faint">Trimmed video</p>
                    <p className="text-[12px] text-muted">
                      <span className="font-mono text-fg">{result.duration.toFixed(1)}s</span> · {formatBytes(result.size)} ·{' '}
                      {result.width}×{result.height} · {result.ext.toUpperCase()}
                      {result.muted ? ' · muted' : ''}
                    </p>
                  </div>
                  <video
                    src={result.url}
                    controls
                    playsInline
                    className="max-h-[360px] w-full rounded-xl border border-line bg-black"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      className={btnPrimary}
                      href={result.url}
                      download={`trimlite-cut.${result.ext}`}
                    >
                      Download .{result.ext}
                    </a>
                    {source && (
                      <>
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => void exportAnimation('gif')}
                          disabled={gifBusy}
                        >
                          {gifBusy ? 'Making animation…' : 'Export GIF'}
                        </button>
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => void exportAnimation('webp')}
                          disabled={gifBusy}
                        >
                          {gifBusy ? 'Making animation…' : 'Export WebP'}
                        </button>
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-faint">
                    Saved smaller than the original?{' '}
                    {source && result.size < source.size
                      ? `Yes — ${formatBytes(source.size - result.size)} less (${Math.round(
                          (1 - result.size / source.size) * 100,
                        )}% smaller than the whole file).`
                      : 'The cut is not smaller than the whole original file'}
                  </p>
                  {gifBusy && gifProgress && <p className="text-[12px] text-muted">{gifProgress}</p>}
                  {gifResult && (
                    <div className="flex flex-col gap-3 rounded-xl border border-line bg-black/20 p-3 sm:flex-row sm:items-center">
                      <img
                        src={gifResult.url}
                        alt={`${gifResult.ext.toUpperCase()} preview of the trimmed clip`}
                        className="max-h-40 w-auto max-w-full self-start rounded-lg border border-line"
                      />
                      <div className="flex flex-col gap-2">
                        <p className="text-[12px] text-muted">
                          {gifResult.ext.toUpperCase()} ready: {gifResult.duration.toFixed(1)}s, max 480px wide, 10 fps ·{' '}
                          {formatBytes(gifResult.size)}
                        </p>
                        <div>
                          <a className={btnGhost} href={gifResult.url} download={`trimlite-cut.${gifResult.ext}`}>
                            Download .{gifResult.ext}
                          </a>
                        </div>
                      </div>
                    </div>
                  )}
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
          Tip: export plays the selected part in real time, so a 5 second cut takes about 5 seconds. To shrink the file
          most, lower the size, pick “Smallest”, or tick “Remove audio”.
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
