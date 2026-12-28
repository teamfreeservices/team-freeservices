import { useCallback, useEffect, useRef, useState } from 'react'

import { encodeGif } from './lib/gif'

type Phase = 'idle' | 'recording' | 'paused' | 'done'

type Recording = {
  url: string
  blob: Blob
  size: number
  durationMs: number
  mime: string
  ext: 'mp4' | 'webm'
}

const btnBase =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const btnGhost = `${btnBase} border border-line text-muted hover:border-line-strong hover:text-fg`
const btnPrimary = `${btnBase} bg-accent font-semibold text-bg hover:opacity-90`

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function pickRecorderFormat(): { mime: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null
  const candidates: { mime: string; ext: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ]
  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mime)) return candidate
    } catch {
      // Keep trying the next candidate.
    }
  }
  return null
}

function waitForEvent(target: HTMLMediaElement, name: string, timeoutMs: number): Promise<void> {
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

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - time) < 0.002) {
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

// Build a small GIF (max 480px wide, 10 fps, max 6 seconds) from the recording.
async function makeGif(
  source: Blob,
  measuredMs: number,
  onProgress: (message: string) => void,
): Promise<Blob> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const objectUrl = URL.createObjectURL(source)
  video.src = objectUrl
  try {
    await waitForEvent(video, 'loadedmetadata', 4000)

    // Some WebM recordings report an infinite duration until they are seeked
    // to the end once.
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      video.currentTime = 1e101
      await waitForEvent(video, 'timeupdate', 900)
    }
    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : measuredMs / 1000
    const sourceWidth = video.videoWidth
    const sourceHeight = video.videoHeight
    if (!sourceWidth || !sourceHeight) throw new Error('The video has no picture.')

    const maxSeconds = Math.min(duration, 6)
    const fps = 10
    const totalFrames = Math.max(1, Math.round(maxSeconds * fps))
    const scale = Math.min(1, 480 / sourceWidth)
    const width = Math.max(2, Math.floor(sourceWidth * scale))
    const height = Math.max(2, Math.floor(sourceHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas is not available.')

    const frames: Uint8ClampedArray[] = []
    for (let i = 0; i < totalFrames; i += 1) {
      onProgress(`Capturing frame ${i + 1} of ${totalFrames}…`)
      const time = Math.min(Math.max(0, i / fps), Math.max(0, duration - 0.001))
      await seekVideo(video, time)
      ctx.drawImage(video, 0, 0, width, height)
      frames.push(ctx.getImageData(0, 0, width, height).data)
    }

    onProgress('Encoding GIF…')
    // Let the progress text paint before the synchronous encoder runs.
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    const bytes = encodeGif(frames, width, height, Math.round(100 / fps))
    return new Blob([bytes as BlobPart], { type: 'image/gif' })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export default function App() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<Recording | null>(null)
  const [gifBusy, setGifBusy] = useState(false)
  const [gifProgress, setGifProgress] = useState('')
  const [gifUrl, setGifUrl] = useState<string | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef(0)
  const pausedAtRef = useRef(0)
  const pausedTotalRef = useRef(0)
  const previewRef = useRef<HTMLVideoElement>(null)

  const currentElapsed = useCallback(() => {
    const now = Date.now()
    const extraPause = pausedAtRef.current > 0 ? now - pausedAtRef.current : 0
    return Math.max(0, now - startedAtRef.current - pausedTotalRef.current - extraPause)
  }, [])

  const releaseStream = useCallback(() => {
    const stream = streamRef.current
    streamRef.current = null
    if (stream) {
      for (const track of stream.getTracks()) track.stop()
    }
    if (previewRef.current) previewRef.current.srcObject = null
  }, [])

  // Show the live preview as soon as the preview element is mounted.
  useEffect(() => {
    const video = previewRef.current
    if (!video || !streamRef.current) return
    if (video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current
      video.muted = true
      void video.play().catch(() => {
        // Autoplay can be blocked; the recording continues.
      })
    }
  }, [phase])

  // Timer while recording or paused.
  useEffect(() => {
    if (phase !== 'recording' && phase !== 'paused') return
    const timer = window.setInterval(() => setElapsed(currentElapsed()), 200)
    return () => window.clearInterval(timer)
  }, [phase, currentElapsed])

  // Stop capture and free URLs when the page closes.
  useEffect(() => {
    return () => {
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          // Ignore.
        }
      }
      const stream = streamRef.current
      if (stream) for (const track of stream.getTracks()) track.stop()
    }
  }, [])

  const clearResult = () => {
    if (result) URL.revokeObjectURL(result.url)
    if (gifUrl) URL.revokeObjectURL(gifUrl)
    setResult(null)
    setGifUrl(null)
    setGifProgress('')
    setElapsed(0)
  }

  const finalize = (format: { mime: string; ext: 'mp4' | 'webm' }, durationMs: number) => {
    const chunks = chunksRef.current
    chunksRef.current = []
    releaseStream()
    recorderRef.current = null
    pausedAtRef.current = 0
    if (chunks.length === 0) {
      setError('No video was recorded. Press Start and pick a tab, window or screen.')
      setPhase('idle')
      return
    }
    const blob = new Blob(chunks, { type: format.mime })
    const url = URL.createObjectURL(blob)
    const duration = durationMs > 0 ? durationMs : currentElapsed()
    if (gifUrl) URL.revokeObjectURL(gifUrl)
    setGifUrl(null)
    setResult({
      url,
      blob,
      size: blob.size,
      durationMs: duration,
      mime: format.mime,
      ext: format.ext,
    })
    setElapsed(duration)
    setPhase('done')
  }

  const startRecording = async () => {
    setError('')
    if (result) clearResult()
    const format = pickRecorderFormat()
    if (!format || !navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record the screen. Use Chrome, Edge, Firefox or Safari on a computer.')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      })
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'AbortError') {
        setError('Screen share was cancelled or blocked. Press Start again and pick a tab, window or screen.')
      } else {
        setError(`Could not start capture: ${err instanceof Error ? err.message : 'unknown error'}`)
      }
      return
    }

    streamRef.current = stream
    const recorder = new MediaRecorder(stream, { mimeType: format.mime })
    recorderRef.current = recorder
    chunksRef.current = []
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = () => finalize(format, currentElapsed())
    recorder.onerror = () => {
      setError('Recording stopped because of a browser error.')
      releaseStream()
      recorderRef.current = null
      setPhase('idle')
    }

    // The browser's own "Stop sharing" button ends the video track.
    const videoTrack = stream.getVideoTracks()[0]
    if (videoTrack) {
      videoTrack.addEventListener('ended', () => {
        const active = recorderRef.current
        if (active && active.state !== 'inactive') {
          try {
            active.stop()
          } catch {
            // Ignore.
          }
        }
      })
    }

    startedAtRef.current = Date.now()
    pausedAtRef.current = 0
    pausedTotalRef.current = 0
    setElapsed(0)
    recorder.start(250)
    setPhase('recording')
  }

  const pauseRecording = () => {
    const recorder = recorderRef.current
    if (!recorder || recorder.state !== 'recording') return
    recorder.pause()
    pausedAtRef.current = Date.now()
    setPhase('paused')
  }

  const resumeRecording = () => {
    const recorder = recorderRef.current
    if (!recorder || recorder.state !== 'paused') return
    recorder.resume()
    pausedTotalRef.current += Date.now() - pausedAtRef.current
    pausedAtRef.current = 0
    setPhase('recording')
  }

  const stopRecording = () => {
    const recorder = recorderRef.current
    if (!recorder || recorder.state === 'inactive') return
    setElapsed(currentElapsed())
    try {
      recorder.stop()
    } catch {
      setError('Could not stop the recording cleanly.')
    }
  }

  const recordAgain = () => {
    clearResult()
    setError('')
    setPhase('idle')
  }

  const exportGif = async () => {
    if (!result || gifBusy) return
    setGifBusy(true)
    setError('')
    setGifProgress('Preparing…')
    try {
      const blob = await makeGif(result.blob, result.durationMs, (message) => setGifProgress(message))
      const url = URL.createObjectURL(blob)
      if (gifUrl) URL.revokeObjectURL(gifUrl)
      setGifUrl(url)
      setGifProgress('')
    } catch (err) {
      setGifProgress('')
      setError(`GIF export failed: ${err instanceof Error ? err.message : 'unknown error'}`)
    } finally {
      setGifBusy(false)
    }
  }

  const stamp = result ? new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) : ''
  const recordingActive = phase === 'recording' || phase === 'paused'

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="size-2.5 rounded-full bg-bg" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">ClipRec</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">
          100% local
        </span>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Record a tab, window or screen
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Save it as MP4 or WebM, or export a small GIF. Recording stays on this device. Nothing is
            uploaded.
          </p>
        </div>

        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-4 sm:p-5">
          {phase === 'idle' && (
            <>
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="relative grid size-11 place-items-center rounded-full bg-accent/15">
                    <span className="size-4 rounded-full bg-accent" />
                  </span>
                  <div>
                    <p className="text-[14px] font-medium">Ready to record</p>
                    <p className="text-[12px] text-muted">No time limit. Pause and resume anytime.</p>
                  </div>
                </div>
                <button type="button" onClick={startRecording} className={btnPrimary}>
                  <span className="size-2.5 rounded-full bg-bg" />
                  Start recording
                </button>
              </div>
              <ul className="grid gap-1.5 rounded-xl border border-line bg-black/20 p-3.5 text-[12px] leading-5 text-muted">
                <li>1. Press Start and pick a browser tab, a window or the whole screen.</li>
                <li>2. Tab or screen audio is included if you tick the share-audio box in the picker.</li>
                <li>3. Press Stop, or use the browser bar, to finish. Then download the file.</li>
              </ul>
            </>
          )}

          {recordingActive && (
            <>
              <div className="relative overflow-hidden rounded-xl border border-line bg-black">
                <video
                  ref={previewRef}
                  muted
                  playsInline
                  className="aspect-video max-h-[420px] w-full bg-black object-contain"
                />
                <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 backdrop-blur">
                  <span
                    className={`size-2.5 rounded-full ${
                      phase === 'paused' ? 'bg-muted' : 'animate-pulse bg-accent'
                    }`}
                  />
                  <span className="font-mono text-[12px] text-white">
                    {phase === 'paused' ? 'PAUSED' : 'REC'} {formatClock(elapsed)}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-muted">
                  {phase === 'paused' ? 'Paused. Resume or stop the recording.' : 'Recording in progress…'}
                </p>
                <div className="flex items-center gap-2">
                  {phase === 'recording' ? (
                    <button type="button" onClick={pauseRecording} className={btnGhost}>
                      Pause
                    </button>
                  ) : (
                    <button type="button" onClick={resumeRecording} className={btnGhost}>
                      Resume
                    </button>
                  )}
                  <button type="button" onClick={stopRecording} className={btnPrimary}>
                    Stop
                  </button>
                </div>
              </div>
            </>
          )}

          {phase === 'done' && result && (
            <>
              <video
                src={result.url}
                controls
                playsInline
                className="max-h-[420px] w-full rounded-xl border border-line bg-black"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
                  <span className="font-mono text-fg">{formatClock(result.durationMs)}</span>
                  <span>{formatBytes(result.size)}</span>
                  <span>{result.ext.toUpperCase()}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a className={btnGhost} href={result.url} download={`cliprec-${stamp}.${result.ext}`}>
                    Download .{result.ext}
                  </a>
                  <button
                    type="button"
                    onClick={exportGif}
                    disabled={gifBusy}
                    className={btnGhost}
                    title="First 6 seconds, max 480px wide, 10 fps"
                  >
                    {gifBusy ? 'Making GIF…' : 'Export GIF'}
                  </button>
                  <button type="button" onClick={recordAgain} className={btnPrimary}>
                    Record again
                  </button>
                </div>
              </div>
              {gifBusy && gifProgress && <p className="text-[12px] text-muted">{gifProgress}</p>}
              {gifUrl && (
                <div className="flex flex-col gap-3 rounded-xl border border-line bg-black/20 p-3 sm:flex-row sm:items-center">
                  <img
                    src={gifUrl}
                    alt="GIF preview of the recording"
                    className="max-h-40 w-auto max-w-full self-start rounded-lg border border-line"
                  />
                  <div className="flex flex-col gap-2">
                    <p className="text-[12px] text-muted">
                      GIF ready: first 6 seconds, max 480px wide, 10 fps.
                    </p>
                    <div>
                      <a className={btnGhost} href={gifUrl} download={`cliprec-${stamp}.gif`}>
                        Download .gif
                      </a>
                    </div>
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
          Tips: recording a <span className="text-muted">tab</span> gives the cleanest picture. A tab
          that is hidden may pause its own drawing. GIF export is limited to short clips to keep files
          small.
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
