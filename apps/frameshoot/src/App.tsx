import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { BACKGROUNDS, drawToCanvas, renderToBlob, type RenderOptions } from './lib/render'

const SAMPLE_CODE = `// FrameShot: paste a screenshot or edit this code
import { useState } from 'react'

export function useCounter(start = 0) {
  const [count, setCount] = useState(start)
  const inc = () => setCount((c) => c + 1)
  return { count, inc }
}
`

const inputCls =
  'w-full rounded-lg border border-line bg-black/25 px-3 py-2 text-[13px] text-fg outline-none placeholder:text-faint focus:border-accent/50'
const btn =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const btnPrimary =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-lg bg-accent px-3 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-3.5">
      <h2 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-muted">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-accent' : 'bg-white/[0.12]'
        }`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  )
}

export default function App() {
  const [mode, setMode] = useState<'screenshot' | 'code'>('code')
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [imageName, setImageName] = useState('')
  const [code, setCode] = useState(SAMPLE_CODE)
  const [title, setTitle] = useState('hello.ts')
  const [bgIndex, setBgIndex] = useState(0)
  const [padding, setPadding] = useState(64)
  const [radius, setRadius] = useState(18)
  const [shadow, setShadow] = useState(true)
  const [chrome, setChrome] = useState(true)
  const [scale, setScale] = useState(2)
  const [status, setStatus] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const objectUrlRef = useRef<string | null>(null)
  const statusTimer = useRef<number | null>(null)

  const showStatus = useCallback((message: string) => {
    setStatus(message)
    if (statusTimer.current) window.clearTimeout(statusTimer.current)
    statusTimer.current = window.setTimeout(() => setStatus(''), 3500)
  }, [])

  const loadFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        showStatus('Choose an image file.')
        return
      }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
      const url = URL.createObjectURL(file)
      objectUrlRef.current = url
      const img = new Image()
      img.onload = () => {
        setImage(img)
        setImageName(file.name)
        setMode('screenshot')
        setTitle(file.name.replace(/\.[^.]+$/, '') || 'Screenshot')
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        if (objectUrlRef.current === url) objectUrlRef.current = null
        showStatus('Could not read this image.')
      }
      img.src = url
    },
    [showStatus],
  )

  // Paste an image from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items
      if (!items) return
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            event.preventDefault()
            loadFile(file)
            return
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [loadFile])

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
      if (statusTimer.current) window.clearTimeout(statusTimer.current)
    }
  }, [])

  const buildOptions = (): RenderOptions => ({
    mode,
    image,
    code,
    title,
    background: BACKGROUNDS[bgIndex],
    padding,
    radius,
    shadow,
    chrome,
  })

  // Live preview.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (mode === 'screenshot' && !image) return
    drawToCanvas(canvas, {
      mode,
      image,
      code,
      title,
      background: BACKGROUNDS[bgIndex],
      padding,
      radius,
      shadow,
      chrome,
    })
  }, [mode, image, code, title, bgIndex, padding, radius, shadow, chrome])

  const copyImage = async () => {
    try {
      if (!('clipboard' in navigator) || typeof ClipboardItem === 'undefined') {
        showStatus('Clipboard image copy is not supported here. Use Download PNG.')
        return
      }
      const blob = await renderToBlob(buildOptions(), scale)
      if (!blob) {
        showStatus('Add an image first.')
        return
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      showStatus('Copied PNG to clipboard.')
    } catch {
      showStatus('Copy failed. Use Download PNG instead.')
    }
  }

  const downloadImage = async () => {
    const blob = await renderToBlob(buildOptions(), scale)
    if (!blob) {
      showStatus('Add an image first.')
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'frameshoot.png'
    link.click()
    URL.revokeObjectURL(url)
    showStatus('Downloaded frameshoot.png')
  }

  const resetStyle = () => {
    setBgIndex(0)
    setPadding(64)
    setRadius(18)
    setShadow(true)
    setChrome(true)
    setScale(2)
  }

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent text-[12px] font-bold text-bg">FS</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">FrameShot</span>
        </div>
        <span className="hidden text-[12px] text-muted sm:block">
          Screenshot and code frames, made in your browser.
        </span>
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5 lg:flex-row lg:overflow-hidden">
        {/* Controls */}
        <div className="flex w-full shrink-0 flex-col gap-3 lg:w-[340px] lg:overflow-y-auto lg:pr-1">
          <Section title="Content">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/25 p-1">
              {(['screenshot', 'code'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setMode(item)}
                  aria-pressed={mode === item}
                  className={`h-8 rounded-lg text-[12px] font-medium capitalize transition-colors ${
                    mode === item ? 'bg-fg text-bg' : 'text-muted hover:text-fg'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            {mode === 'screenshot' ? (
              <div>
                <div
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDragOver(true)
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setDragOver(false)
                    const file = event.dataTransfer.files?.[0]
                    if (file) loadFile(file)
                  }}
                  className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-3 py-5 text-center transition-colors ${
                    dragOver ? 'border-accent/70 bg-accent/10' : 'border-line bg-black/20'
                  }`}
                >
                  <p className="text-[12px] leading-5 text-muted">
                    Paste a screenshot with <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[11px]">Ctrl+V</kbd>,
                    drop a file here, or
                  </p>
                  <button type="button" className={btn} onClick={() => fileInputRef.current?.click()}>
                    Choose image
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) loadFile(file)
                      event.target.value = ''
                    }}
                  />
                </div>
                {image && (
                  <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 truncate text-muted">{imageName || 'Pasted image'}</span>
                    <button
                      type="button"
                      className="shrink-0 text-faint underline underline-offset-2 hover:text-fg"
                      onClick={() => {
                        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
                        objectUrlRef.current = null
                        setImage(null)
                        setImageName('')
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <textarea
                value={code}
                onChange={(event) => setCode(event.target.value)}
                spellCheck={false}
                rows={8}
                placeholder="Paste your code here"
                className="w-full resize-y rounded-xl border border-line bg-black/25 p-3 text-[12px] leading-5 text-fg outline-none placeholder:text-faint focus:border-accent/50"
              />
            )}
          </Section>

          <Section title="Window">
            <Toggle checked={chrome} onChange={setChrome} label="Window frame and dots" />
            <div>
              <label className="mb-1 block text-[11px] text-faint" htmlFor="fs-title">
                Window title
              </label>
              <input
                id="fs-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className={inputCls}
                placeholder="hello.ts"
              />
            </div>
          </Section>

          <Section title="Style">
            <div>
              <span className="mb-2 block text-[11px] text-faint">Background</span>
              <div className="grid grid-cols-6 gap-2">
                {BACKGROUNDS.map((bg, index) => {
                  const style =
                    bg.colors.length >= 2
                      ? { backgroundImage: `linear-gradient(135deg, ${bg.colors[0]}, ${bg.colors[1]})` }
                      : bg.colors.length === 1
                        ? { background: bg.colors[0] }
                        : { backgroundImage: 'repeating-conic-gradient(#3a3f47 0% 25%, #1b1f25 0% 50%)', backgroundSize: '10px 10px' }
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      title={bg.label}
                      aria-label={bg.label}
                      aria-pressed={bgIndex === index}
                      onClick={() => setBgIndex(index)}
                      style={style}
                      className={`aspect-square rounded-lg border transition-transform hover:scale-105 ${
                        bgIndex === index ? 'border-accent ring-2 ring-accent/60' : 'border-line'
                      }`}
                    />
                  )
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[12px]">
                <label htmlFor="fs-padding" className="text-muted">
                  Padding
                </label>
                <span className="text-faint">{padding}px</span>
              </div>
              <input
                id="fs-padding"
                type="range"
                min={16}
                max={140}
                step={4}
                value={padding}
                onChange={(event) => setPadding(Number(event.target.value))}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[12px]">
                <label htmlFor="fs-radius" className="text-muted">
                  Corner radius
                </label>
                <span className="text-faint">{radius}px</span>
              </div>
              <input
                id="fs-radius"
                type="range"
                min={0}
                max={36}
                step={1}
                value={radius}
                onChange={(event) => setRadius(Number(event.target.value))}
                className="w-full"
              />
            </div>

            <Toggle checked={shadow} onChange={setShadow} label="Drop shadow" />

            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-muted">Export scale</span>
              <div className="flex items-center gap-1 rounded-lg bg-black/25 p-1">
                {[1, 2].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setScale(value)}
                    aria-pressed={scale === value}
                    className={`h-7 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                      scale === value ? 'bg-fg text-bg' : 'text-muted hover:text-fg'
                    }`}
                  >
                    {value}x
                  </button>
                ))}
              </div>
            </div>

            <button type="button" onClick={resetStyle} className="self-start text-[12px] text-faint underline underline-offset-2 hover:text-fg">
              Reset style
            </button>
          </Section>
        </div>

        {/* Preview */}
        <section className="flex min-h-[340px] min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Preview</span>
            <div className="flex items-center gap-1.5">
              <button type="button" className={btn} onClick={copyImage}>
                Copy image
              </button>
              <button type="button" className={btnPrimary} onClick={downloadImage}>
                Download PNG
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-auto bg-black/25 p-4">
            {mode === 'screenshot' && !image ? (
              <div className="grid w-full max-w-md place-items-center rounded-xl border border-dashed border-line px-4 py-12 text-center">
                <p className="text-[13px] text-muted">No screenshot yet.</p>
                <p className="mt-1 text-[12px] text-faint">
                  Paste an image (Ctrl+V) or choose one on the left.
                </p>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                className="block max-h-[68vh] max-w-full rounded-xl object-contain shadow-2xl"
                style={{ maxHeight: '68vh' }}
              />
            )}
            {status && <p className="text-[12px] text-accent">{status}</p>}
          </div>
        </section>
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
