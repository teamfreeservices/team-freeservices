// Canvas renderer for FrameShot. Draws a window-framed screenshot or code
// snippet on a gradient background. Runs fully in the browser.

export type Background = { id: string; label: string; colors: string[] }

export const BACKGROUNDS: Background[] = [
  { id: 'sunset', label: 'Sunset', colors: ['#ff7a45', '#ff4d6d'] },
  { id: 'ocean', label: 'Ocean', colors: ['#2563eb', '#06b6d4'] },
  { id: 'grape', label: 'Grape', colors: ['#7c3aed', '#ec4899'] },
  { id: 'forest', label: 'Forest', colors: ['#059669', '#84cc16'] },
  { id: 'sky', label: 'Sky', colors: ['#38bdf8', '#818cf8'] },
  { id: 'peach', label: 'Peach', colors: ['#fda4af', '#fcd34d'] },
  { id: 'night', label: 'Night', colors: ['#111827', '#3b4252'] },
  { id: 'slate', label: 'Slate', colors: ['#0f172a', '#475569'] },
  { id: 'white', label: 'White', colors: ['#ffffff'] },
  { id: 'ink', label: 'Ink', colors: ['#0d0f12'] },
  { id: 'transparent', label: 'Transparent', colors: [] },
]

export type RenderOptions = {
  mode: 'screenshot' | 'code'
  image: HTMLImageElement | null
  code: string
  title: string
  background: Background
  padding: number
  radius: number
  shadow: boolean
  chrome: boolean
}

const FONT_MONO = '15px ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace'
const FONT_SANS = '600 13px "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
const LINE_HEIGHT = 24
const CODE_PAD_X = 28
const CODE_PAD_Y = 24
const MAX_CODE_W = 720
const BAR_H = 40
const MAX_IMAGE_W = 2000
const MIN_CODE_W = 360

export type Layout = {
  winW: number
  winH: number
  barH: number
  contentW: number
  contentH: number
  totalW: number
  totalH: number
  lines: string[]
}

let measureContext: CanvasRenderingContext2D | null = null

function getMeasureContext(): CanvasRenderingContext2D {
  if (!measureContext) {
    const canvas = document.createElement('canvas')
    measureContext = canvas.getContext('2d')
  }
  if (!measureContext) throw new Error('Canvas 2D is not available.')
  return measureContext
}

function wrapCode(code: string): string[] {
  const ctx = getMeasureContext()
  ctx.font = FONT_MONO
  const out: string[] = []
  for (const raw of code.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.length > 0 ? raw : ' '
    if (ctx.measureText(line).width <= MAX_CODE_W) {
      out.push(line)
      continue
    }
    let rest = line
    while (ctx.measureText(rest).width > MAX_CODE_W) {
      let cut = rest.length - 1
      while (cut > 1 && ctx.measureText(rest.slice(0, cut)).width > MAX_CODE_W) cut -= 1
      // Prefer a space break when one is near the cut.
      const space = rest.lastIndexOf(' ', cut)
      if (space > cut * 0.6) cut = space + 1
      out.push(rest.slice(0, cut))
      rest = rest.slice(cut)
    }
    if (rest) out.push(rest)
    if (out.length > 400) break
  }
  return out.length > 0 ? out : [' ']
}

export function computeLayout(opts: RenderOptions): Layout | null {
  if (opts.mode === 'screenshot' && !opts.image) return null
  const barH = opts.chrome ? BAR_H : 0
  let contentW: number
  let contentH: number
  let lines: string[] = []

  if (opts.mode === 'screenshot' && opts.image) {
    const naturalW = opts.image.naturalWidth || 1
    const naturalH = opts.image.naturalHeight || 1
    if (naturalW > MAX_IMAGE_W) {
      contentW = MAX_IMAGE_W
      contentH = Math.round((naturalH * MAX_IMAGE_W) / naturalW)
    } else {
      contentW = naturalW
      contentH = naturalH
    }
  } else {
    lines = wrapCode(opts.code)
    const ctx = getMeasureContext()
    ctx.font = FONT_MONO
    let widest = 0
    for (const line of lines) widest = Math.max(widest, ctx.measureText(line).width)
    contentW = Math.max(MIN_CODE_W, Math.ceil(widest) + CODE_PAD_X * 2)
    contentH = Math.max(160, lines.length * LINE_HEIGHT + CODE_PAD_Y * 2 + 8)
  }

  const winW = contentW
  const winH = barH + contentH
  return {
    winW,
    winH,
    barH,
    contentW,
    contentH,
    totalW: winW + opts.padding * 2,
    totalH: winH + opts.padding * 2,
    lines,
  }
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
}

type Token = { text: string; color: string }

const KEYWORDS = new Set([
  'function', 'const', 'let', 'var', 'return', 'if', 'else', 'for', 'while', 'import', 'from', 'export',
  'default', 'class', 'extends', 'new', 'async', 'await', 'true', 'false', 'null', 'undefined', 'def',
  'None', 'True', 'False', 'try', 'catch', 'finally', 'throw', 'typeof', 'interface', 'type', 'in', 'of',
])

const COLOR_TEXT = '#e6edf3'
const COLOR_COMMENT = '#7c8794'
const COLOR_STRING = '#a5d6a7'
const COLOR_NUMBER = '#f6c177'
const COLOR_KEYWORD = '#c4a7ff'

function tokenize(line: string): Token[] {
  const trimmed = line.trimStart()
  if (trimmed.startsWith('//') || trimmed.startsWith('#')) return [{ text: line, color: COLOR_COMMENT }]
  const tokens: Token[] = []
  const re = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)\b/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(line)) !== null) {
    if (match.index > last) tokens.push({ text: line.slice(last, match.index), color: COLOR_TEXT })
    if (match[1]) tokens.push({ text: match[1], color: COLOR_STRING })
    else if (match[2]) tokens.push({ text: match[2], color: COLOR_NUMBER })
    else if (match[3] && KEYWORDS.has(match[3])) tokens.push({ text: match[3], color: COLOR_KEYWORD })
    else tokens.push({ text: match[0], color: COLOR_TEXT })
    last = match.index + match[0].length
  }
  if (last < line.length) tokens.push({ text: line.slice(last), color: COLOR_TEXT })
  return tokens
}

export function drawFrame(ctx: CanvasRenderingContext2D, opts: RenderOptions, layout: Layout) {
  const { totalW, totalH, winW, winH, barH, contentW, contentH, lines } = layout
  const pad = opts.padding
  const radius = opts.radius

  ctx.clearRect(0, 0, totalW, totalH)

  // Background
  if (opts.background.colors.length >= 2) {
    const gradient = ctx.createLinearGradient(0, 0, totalW, totalH)
    gradient.addColorStop(0, opts.background.colors[0])
    gradient.addColorStop(1, opts.background.colors[1])
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, totalW, totalH)
  } else if (opts.background.colors.length === 1) {
    ctx.fillStyle = opts.background.colors[0]
    ctx.fillRect(0, 0, totalW, totalH)
  }

  // Drop shadow under the window
  if (opts.shadow) {
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.5)'
    ctx.shadowBlur = 48
    ctx.shadowOffsetY = 18
    ctx.fillStyle = opts.mode === 'code' ? '#0f1216' : '#15181d'
    roundRectPath(ctx, pad, pad, winW, winH, radius)
    ctx.fill()
    ctx.restore()
  }

  // Window with rounded corners
  ctx.save()
  roundRectPath(ctx, pad, pad, winW, winH, radius)
  ctx.clip()

  ctx.fillStyle = opts.mode === 'code' ? '#0f1216' : '#15181d'
  ctx.fillRect(pad, pad, winW, winH)

  if (opts.chrome) {
    ctx.fillStyle = '#20242b'
    ctx.fillRect(pad, pad, winW, BAR_H)
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fillRect(pad, pad + BAR_H - 1, winW, 1)

    const dotY = pad + BAR_H / 2
    const dotColors = ['#ff5f57', '#febc2e', '#28c840']
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath()
      ctx.arc(pad + 20 + i * 20, dotY, 6, 0, Math.PI * 2)
      ctx.fillStyle = dotColors[i]
      ctx.fill()
    }

    const title = opts.title.trim()
    if (title) {
      ctx.font = FONT_SANS
      ctx.fillStyle = 'rgba(255,255,255,0.58)'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(title, pad + winW / 2, dotY, Math.max(40, winW - 160))
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
    }
  }

  if (opts.mode === 'screenshot' && opts.image) {
    ctx.drawImage(opts.image, pad, pad + barH, contentW, contentH)
  } else {
    ctx.font = FONT_MONO
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    for (let i = 0; i < lines.length; i += 1) {
      let x = pad + CODE_PAD_X
      const y = pad + barH + CODE_PAD_Y + i * LINE_HEIGHT
      for (const token of tokenize(lines[i])) {
        ctx.fillStyle = token.color
        ctx.fillText(token.text, x, y)
        x += ctx.measureText(token.text).width
      }
    }
    ctx.textBaseline = 'alphabetic'
  }

  ctx.restore()

  // Subtle inner border so light backgrounds still show the window edge
  ctx.save()
  roundRectPath(ctx, pad + 0.5, pad + 0.5, winW - 1, winH - 1, Math.max(0, radius - 0.5))
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

// Draws the preview canvas at 1x. Returns false when there is nothing to draw.
export function drawToCanvas(canvas: HTMLCanvasElement, opts: RenderOptions): boolean {
  const layout = computeLayout(opts)
  if (!layout) return false
  canvas.width = layout.totalW
  canvas.height = layout.totalH
  const ctx = canvas.getContext('2d')
  if (!ctx) return false
  drawFrame(ctx, opts, layout)
  return true
}

export async function renderToBlob(opts: RenderOptions, scale: number): Promise<Blob | null> {
  const layout = computeLayout(opts)
  if (!layout) return null
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(layout.totalW * scale)
  canvas.height = Math.round(layout.totalH * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(scale, scale)
  drawFrame(ctx, opts, layout)
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}
