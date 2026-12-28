import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  baseName,
  clampBox,
  exportBlob,
  FORMATS,
  makeId,
  renderImage,
  type BrushStroke,
  type ExportFormat,
  type Redaction,
  type RedactionMode,
} from './lib/redact'

const MIN_BOX = 8

const btn =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const btnPrimary =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-lg bg-accent px-3 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40'

type Tool = 'box' | 'brush'

type DragState =
  | { kind: 'draw'; startX: number; startY: number }
  | { kind: 'stroke' }
  | { kind: 'resize'; id: string; startX: number; startY: number; box: Redaction }

type Snapshot = { boxes: Redaction[]; strokes: BrushStroke[] }

function previewScaleFor(image: HTMLImageElement | null): number {
  if (!image) return 1
  return Math.min(1, 1200 / image.naturalWidth, 900 / image.naturalHeight)
}

export default function App() {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [imageName, setImageName] = useState('')
  const [boxes, setBoxes] = useState<Redaction[]>([])
  const [strokes, setStrokes] = useState<BrushStroke[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Redaction | null>(null)
  const [draftStroke, setDraftStroke] = useState<BrushStroke | null>(null)
  const [tool, setTool] = useState<Tool>('box')
  const [mode, setMode] = useState<RedactionMode>('mosaic')
  const [strength, setStrength] = useState(16)
  const [brushSize, setBrushSize] = useState(36)
  const [historyLen, setHistoryLen] = useState(0)
  const [format, setFormat] = useState<ExportFormat>('png')
  const [quality, setQuality] = useState(0.9)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [status, setStatus] = useState('')

  const fileRef = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const objectUrlRef = useRef<string | null>(null)
  const statusTimer = useRef<number | null>(null)
  const historyRef = useRef<Snapshot[]>([])
  const boxesRef = useRef(boxes)
  const strokesRef = useRef(strokes)
  boxesRef.current = boxes
  strokesRef.current = strokes

  const pushHistory = useCallback(() => {
    historyRef.current.push({ boxes: boxesRef.current, strokes: strokesRef.current })
    if (historyRef.current.length > 60) historyRef.current.shift()
    setHistoryLen(historyRef.current.length)
  }, [])

  const showStatus = useCallback((message: string) => {
    setStatus(message)
    if (statusTimer.current) window.clearTimeout(statusTimer.current)
    statusTimer.current = window.setTimeout(() => setStatus(''), 3500)
  }, [])

  const loadFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        showStatus('Choose an image file (PNG, JPG, WebP...).')
        return
      }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
      const url = URL.createObjectURL(file)
      objectUrlRef.current = url
      const img = new Image()
      img.onload = () => {
        setImage(img)
        setImageName(file.name)
        setBoxes([])
        setStrokes([])
        setSelectedId(null)
        setDraft(null)
        setDraftStroke(null)
        historyRef.current = []
        setHistoryLen(0)
        dragRef.current = null
        setStatus('')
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

  const resetImage = useCallback(() => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    objectUrlRef.current = null
    setImage(null)
    setImageName('')
    setBoxes([])
    setStrokes([])
    setSelectedId(null)
    setDraft(null)
    setDraftStroke(null)
    historyRef.current = []
    setHistoryLen(0)
    dragRef.current = null
    setStatus('')
  }, [])

  // Paste a screenshot from the clipboard.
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

  const visibleBoxes = useMemo(() => (draft ? [...boxes, draft] : boxes), [boxes, draft])
  const visibleStrokes = useMemo(
    () => (draftStroke ? [...strokes, draftStroke] : strokes),
    [strokes, draftStroke],
  )

  // Live preview with the redactions applied.
  useEffect(() => {
    const canvas = previewRef.current
    if (!canvas) return
    if (!image) {
      canvas.width = 0
      canvas.height = 0
      return
    }
    const scale = previewScaleFor(image)
    const rendered = renderImage(image, visibleBoxes, visibleStrokes, scale)
    canvas.width = rendered.width
    canvas.height = rendered.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(rendered, 0, 0)

    const selected = visibleBoxes.find((box) => box.id === selectedId)
    if (selected) {
      const sx = selected.x * scale
      const sy = selected.y * scale
      const sw = selected.w * scale
      const sh = selected.h * scale
      ctx.save()
      ctx.strokeStyle = '#a78bfa'
      ctx.lineWidth = 2
      ctx.setLineDash([6, 4])
      ctx.strokeRect(sx + 1, sy + 1, Math.max(0, sw - 2), Math.max(0, sh - 2))
      ctx.setLineDash([])
      const hs = 10
      ctx.fillStyle = '#a78bfa'
      ctx.fillRect(sx + sw - hs / 2, sy + sh - hs / 2, hs, hs)
      ctx.strokeStyle = '#0e0d13'
      ctx.lineWidth = 1.5
      ctx.strokeRect(sx + sw - hs / 2, sy + sh - hs / 2, hs, hs)
      ctx.restore()
    }
  }, [image, visibleBoxes, visibleStrokes, selectedId])

  const deleteBox = useCallback(
    (id: string) => {
      pushHistory()
      setBoxes((current) => current.filter((box) => box.id !== id))
      setSelectedId((current) => (current === id ? null : current))
    },
    [pushHistory],
  )

  const undo = useCallback(() => {
    const previous = historyRef.current.pop()
    if (!previous) return
    setBoxes(previous.boxes)
    setStrokes(previous.strokes)
    setSelectedId(null)
    setDraft(null)
    setDraftStroke(null)
    dragRef.current = null
    setHistoryLen(historyRef.current.length)
  }, [])

  const selectBox = useCallback((box: Redaction) => {
    setSelectedId(box.id)
    setMode(box.mode)
    setStrength(box.strength)
  }, [])

  // Delete / Backspace removes the selected box, Escape deselects.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (typing) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undo()
        return
      }
      if (event.key === 'Escape') {
        setSelectedId(null)
        return
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault()
        deleteBox(selectedId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId, deleteBox, undo])

  const toNatural = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const rect = canvas.getBoundingClientRect()
    if (!image || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 }
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height
    const scale = previewScaleFor(image)
    return { x: Math.max(0, Math.min(image.naturalWidth, px / scale)), y: Math.max(0, Math.min(image.naturalHeight, py / scale)) }
  }

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image || !previewRef.current) return
    const canvas = previewRef.current
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    if (tool === 'brush') {
      const point = toNatural(event)
      dragRef.current = { kind: 'stroke' }
      setDraftStroke({ id: 'draft', mode, strength, size: brushSize, points: [point] })
      setSelectedId(null)
      canvas.setPointerCapture(event.pointerId)
      return
    }

    const scale = previewScaleFor(image)
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height

    const selected = boxes.find((box) => box.id === selectedId)
    if (selected) {
      const hx = (selected.x + selected.w) * scale
      const hy = (selected.y + selected.h) * scale
      if (Math.abs(px - hx) <= 12 && Math.abs(py - hy) <= 12) {
        pushHistory()
        dragRef.current = {
          kind: 'resize',
          id: selected.id,
          startX: event.clientX,
          startY: event.clientY,
          box: { ...selected },
        }
        canvas.setPointerCapture(event.pointerId)
        return
      }
    }

    const point = toNatural(event)
    dragRef.current = { kind: 'draw', startX: point.x, startY: point.y }
    setDraft({ id: 'draft', x: point.x, y: point.y, w: 0, h: 0, mode, strength })
    setSelectedId(null)
    canvas.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (!drag || !image) return
    if (drag.kind === 'stroke') {
      const point = toNatural(event)
      setDraftStroke((current) => {
        if (!current) return current
        const last = current.points[current.points.length - 1]
        if (last && Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return current
        return { ...current, points: [...current.points, point] }
      })
      return
    }
    if (drag.kind === 'draw') {
      const point = toNatural(event)
      const clamped = clampBox(
        Math.min(drag.startX, point.x),
        Math.min(drag.startY, point.y),
        Math.abs(point.x - drag.startX),
        Math.abs(point.y - drag.startY),
        image.naturalWidth,
        image.naturalHeight,
      )
      setDraft({ id: 'draft', ...clamped, mode, strength })
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const scale = previewScaleFor(image)
    const dx = ((event.clientX - drag.startX) / rect.width) * event.currentTarget.width / scale
    const dy = ((event.clientY - drag.startY) / rect.height) * event.currentTarget.height / scale
    const nextW = Math.max(MIN_BOX, Math.min(image.naturalWidth - drag.box.x, drag.box.w + dx))
    const nextH = Math.max(MIN_BOX, Math.min(image.naturalHeight - drag.box.y, drag.box.h + dy))
    setBoxes((current) =>
      current.map((box) => (box.id === drag.id ? { ...box, w: nextW, h: nextH } : box)),
    )
  }

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || !image) {
      setDraft(null)
      return
    }
    if (drag.kind === 'resize') {
      setDraft(null)
      return
    }
    if (drag.kind === 'stroke') {
      if (draftStroke && draftStroke.points.length > 0) {
        pushHistory()
        setStrokes((list) => [...list, { ...draftStroke, id: makeId() }])
      }
      setDraftStroke(null)
      return
    }
    const point = toNatural(event)
    const clamped = clampBox(
      Math.min(drag.startX, point.x),
      Math.min(drag.startY, point.y),
      Math.abs(point.x - drag.startX),
      Math.abs(point.y - drag.startY),
      image.naturalWidth,
      image.naturalHeight,
    )
    setDraft(null)
    if (clamped.w >= MIN_BOX && clamped.h >= MIN_BOX) {
      const box: Redaction = { id: makeId(), ...clamped, mode, strength }
      pushHistory()
      setBoxes((current) => [...current, box])
      setSelectedId(box.id)
      return
    }
    // A plain click selects the topmost box under the pointer.
    const hit = [...boxes]
      .reverse()
      .find(
        (box) => point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h,
      )
    if (hit) selectBox(hit)
    else setSelectedId(null)
  }

  const onPointerCancel = () => {
    dragRef.current = null
    setDraft(null)
    setDraftStroke(null)
  }

  const changeMode = (next: RedactionMode) => {
    setMode(next)
    if (selectedId) {
      setBoxes((current) => current.map((box) => (box.id === selectedId ? { ...box, mode: next } : box)))
    }
  }

  const changeStrength = (value: number) => {
    setStrength(value)
    if (selectedId) {
      setBoxes((current) =>
        current.map((box) => (box.id === selectedId ? { ...box, strength: value } : box)),
      )
    }
  }

  const clearAll = () => {
    if (boxes.length === 0 && strokes.length === 0) return
    pushHistory()
    setBoxes([])
    setStrokes([])
    setSelectedId(null)
    setDraft(null)
    setDraftStroke(null)
  }

  const copyImage = async () => {
    if (!image) return
    try {
      if (!('clipboard' in navigator) || typeof ClipboardItem === 'undefined') {
        showStatus('Clipboard image copy is not supported here. Use Download instead.')
        return
      }
      const blob = await exportBlob(image, boxes, strokes, 'png', 1)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      showStatus('Copied PNG to clipboard.')
    } catch {
      showStatus('Copy failed. Use Download instead.')
    }
  }

  const download = async () => {
    if (!image || busy) return
    setBusy(true)
    try {
      const meta = FORMATS.find((entry) => entry.key === format) ?? FORMATS[0]
      const blob = await exportBlob(image, boxes, strokes, format, quality)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const name = `${baseName(imageName || 'screenshot')}-redacted.${meta.ext}`
      link.href = url
      link.download = name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      showStatus(`Downloaded ${name}`)
    } catch (error) {
      showStatus(error instanceof Error ? error.message : 'Could not save the image.')
    } finally {
      setBusy(false)
    }
  }

  const selectedIndex = boxes.findIndex((box) => box.id === selectedId)
  const strengthLabel = mode === 'blur' ? 'Blur radius' : 'Mosaic block size'
  const totalItems = boxes.length + strokes.length

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="shrink-0 border-b border-line">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-7 place-items-center rounded-lg bg-accent text-[12px] font-bold text-bg">SS</span>
            <span className="text-[15px] font-semibold tracking-[-0.02em]">SafeShot</span>
          </div>
          <span className="hidden text-[12px] text-muted sm:block">Blur and mosaic screenshots before you share.</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-5 sm:px-6">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) loadFile(file)
            event.target.value = ''
          }}
        />

        <p className="mb-3 text-[12px] text-muted">
          Everything stays on this device. Nothing is uploaded.
        </p>

        {!image ? (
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
              const file = event.dataTransfer.files?.[0]
              if (file) loadFile(file)
            }}
            className={`flex min-h-[320px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center transition-colors ${
              dragOver ? 'border-accent bg-accent/[0.08]' : 'border-line-strong bg-panel hover:border-accent/50'
            }`}
          >
            <span className="grid size-12 place-items-center rounded-2xl bg-accent/15 text-accent">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M3 9h18M9 3v18" />
              </svg>
            </span>
            <span className="text-[16px] font-medium">Drop an image here or click to choose</span>
            <span className="text-[13px] text-muted">Or paste a screenshot with Ctrl+V · then drag boxes over private parts</span>
          </button>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left: canvas */}
            <section className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-panel px-4 py-2.5">
                <span className="min-w-0 truncate text-[12px] text-muted">
                  {imageName || 'Pasted image'} · {image.naturalWidth} × {image.naturalHeight} px · {boxes.length} box
                  {boxes.length === 1 ? '' : 'es'}
                  {strokes.length > 0 && ` · ${strokes.length} brush stroke${strokes.length === 1 ? '' : 's'}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
                    Change image
                  </button>
                  <button type="button" className={btn} onClick={resetImage}>
                    Reset
                  </button>
                </div>
              </div>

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
                className={`flex min-h-[280px] items-center justify-center overflow-hidden rounded-2xl border bg-black/25 p-3 ${
                  dragOver ? 'border-accent' : 'border-line'
                }`}
              >
                <canvas
                  ref={previewRef}
                  aria-label="Image preview. Draw boxes or paint with the brush to cover private parts."
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                  className="block h-auto max-h-[70vh] w-auto max-w-full touch-none select-none rounded-xl shadow-2xl"
                  style={{ cursor: 'crosshair' }}
                />
              </div>
              <p className="text-[11px] leading-5 text-faint">
                {tool === 'brush'
                  ? 'Brush on the image to cover private parts. Pick Box to draw rectangles instead. Press Ctrl+Z or Undo to step back.'
                  : 'Drag on the image to draw a box. Click a box to select it, drag the corner handle to resize, or press Delete to remove it. Press Ctrl+Z or Undo to step back.'}
              </p>
            </section>

            {/* Right: controls */}
            <aside className="flex h-fit flex-col gap-4 lg:sticky lg:top-4">
              <section className="rounded-2xl border border-line bg-panel p-3.5">
                <h2 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
                  Redaction tool{selectedIndex >= 0 ? ` · box ${selectedIndex + 1} selected` : ''}
                </h2>
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['box', 'brush'] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setTool(item)}
                        aria-pressed={tool === item}
                        className={`h-9 rounded-lg text-[12px] font-medium transition-colors ${
                          tool === item ? 'bg-fg text-bg' : 'border border-line text-muted hover:border-line-strong hover:text-fg'
                        }`}
                      >
                        {item === 'box' ? 'Box' : 'Brush'}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['mosaic', 'blur', 'solid'] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => changeMode(item)}
                        aria-pressed={mode === item}
                        className={`h-9 rounded-lg text-[12px] font-medium capitalize transition-colors ${
                          mode === item ? 'bg-fg text-bg' : 'border border-line text-muted hover:border-line-strong hover:text-fg'
                        }`}
                      >
                        {item === 'solid' ? 'Solid' : item}
                      </button>
                    ))}
                  </div>

                  {tool === 'brush' && (
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[12px]">
                        <label htmlFor="ss-brush-size" className="text-muted">
                          Brush size
                        </label>
                        <span className="font-mono text-faint">{brushSize}px</span>
                      </div>
                      <input
                        id="ss-brush-size"
                        type="range"
                        min={4}
                        max={200}
                        step={2}
                        value={brushSize}
                        onChange={(event) => setBrushSize(Number(event.target.value))}
                        className="w-full"
                      />
                    </div>
                  )}

                  {mode !== 'solid' && (
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[12px]">
                        <label htmlFor="ss-strength" className="text-muted">
                          {strengthLabel}
                        </label>
                        <span className="font-mono text-faint">{strength}px</span>
                      </div>
                      <input
                        id="ss-strength"
                        type="range"
                        min={4}
                        max={48}
                        step={2}
                        value={strength}
                        onChange={(event) => changeStrength(Number(event.target.value))}
                        className="w-full"
                      />
                      <p className="mt-1 text-[11px] leading-4 text-faint">
                        {selectedId && tool === 'box' ? 'Changes the selected box. ' : 'Used for new redactions. '}
                        {mode === 'blur'
                          ? 'Higher values blur more.'
                          : 'Higher values make bigger pixels.'}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className={btn}
                      onClick={undo}
                      disabled={historyLen === 0}
                      title="Undo (Ctrl+Z)"
                    >
                      Undo
                    </button>
                    <button type="button" className={btn} onClick={clearAll} disabled={totalItems === 0}>
                      Clear all
                    </button>
                    <button
                      type="button"
                      className={btn}
                      onClick={() => selectedId && deleteBox(selectedId)}
                      disabled={!selectedId || tool === 'brush'}
                    >
                      Delete selected
                    </button>
                  </div>

                  {boxes.length > 0 && (
                    <ul className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                      {boxes.map((box, index) => (
                        <li key={box.id}>
                          <div
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] ${
                              box.id === selectedId
                                ? 'border-accent/60 bg-accent/[0.08] text-fg'
                                : 'border-line text-muted'
                            }`}
                          >
                            <button
                              type="button"
                              className="min-w-0 flex-1 truncate text-left"
                              onClick={() => selectBox(box)}
                            >
                              Box {index + 1} · {box.mode} · {box.w}×{box.h}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove box ${index + 1}`}
                              onClick={() => deleteBox(box.id)}
                              className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-faint hover:bg-white/[0.06] hover:text-fg"
                            >
                              ✕
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-line bg-panel p-3.5">
                <h2 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Export</h2>
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {FORMATS.map((entry) => (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => setFormat(entry.key)}
                        aria-pressed={format === entry.key}
                        className={`h-9 rounded-lg text-[12px] font-medium transition-colors ${
                          format === entry.key
                            ? 'bg-fg text-bg'
                            : 'border border-line text-muted hover:border-line-strong hover:text-fg'
                        }`}
                      >
                        {entry.label}
                      </button>
                    ))}
                  </div>

                  {format !== 'png' && (
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[12px]">
                        <label htmlFor="ss-quality" className="text-muted">
                          Quality
                        </label>
                        <span className="font-mono text-faint">{Math.round(quality * 100)}%</span>
                      </div>
                      <input
                        id="ss-quality"
                        type="range"
                        min={0.3}
                        max={1}
                        step={0.05}
                        value={quality}
                        onChange={(event) => setQuality(Number(event.target.value))}
                        className="w-full"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" className={btn} onClick={() => void copyImage()}>
                      Copy image
                    </button>
                    <button type="button" className={btnPrimary} onClick={() => void download()} disabled={busy}>
                      {busy ? 'Saving…' : `Download ${format === 'jpeg' ? 'JPG' : format.toUpperCase()}`}
                    </button>
                  </div>
                  <p className="text-[11px] leading-4 text-faint">
                    The saved file is rendered at full resolution ({image.naturalWidth} × {image.naturalHeight} px) with
                    every box applied.
                  </p>
                </div>
              </section>

              <section className="rounded-2xl border border-line bg-panel p-3.5">
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Next step</h2>
                <p className="mb-2.5 text-[12px] leading-5 text-muted">
                  Redact here, then add a frame in FrameShot or shrink size in PixelLite.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <a className={btn} href="https://fs-frameshot.pages.dev" target="_blank" rel="noreferrer">
                    Open FrameShot
                  </a>
                  <a className={btn} href="https://fs-pixellite.pages.dev" target="_blank" rel="noreferrer">
                    Open PixelLite
                  </a>
                </div>
              </section>

              {status && <p className="px-1 text-[12px] text-accent">{status}</p>}
            </aside>
          </div>
        )}
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
