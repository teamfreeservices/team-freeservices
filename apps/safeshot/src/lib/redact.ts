export type RedactionMode = 'blur' | 'mosaic' | 'solid'

export type Redaction = {
  id: string
  x: number
  y: number
  w: number
  h: number
  mode: RedactionMode
  strength: number
}

export type StrokePoint = { x: number; y: number }

export type BrushStroke = {
  id: string
  mode: RedactionMode
  strength: number
  size: number
  points: StrokePoint[]
}

export type ExportFormat = 'png' | 'jpeg' | 'webp'

export const SOLID_COLOR = '#000000'

export const FORMATS: { key: ExportFormat; label: string; ext: string; mime: string }[] = [
  { key: 'png', label: 'PNG', ext: 'png', mime: 'image/png' },
  { key: 'jpeg', label: 'JPG', ext: 'jpg', mime: 'image/jpeg' },
  { key: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp' },
]

export function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `box-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function clampBox(
  x: number,
  y: number,
  w: number,
  h: number,
  maxW: number,
  maxH: number,
): { x: number; y: number; w: number; h: number } {
  const left = Math.max(0, Math.min(maxW, x))
  const top = Math.max(0, Math.min(maxH, y))
  const right = Math.max(left, Math.min(maxW, x + w))
  const bottom = Math.max(top, Math.min(maxH, y + h))
  return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) }
}

// Fill a rectangle with mosaic pixels sampled from the snapshot.
function drawMosaicRect(
  ctx: CanvasRenderingContext2D,
  snapshot: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  pixel: number,
) {
  const tw = Math.max(1, Math.round(sw / pixel))
  const th = Math.max(1, Math.round(sh / pixel))
  const small = document.createElement('canvas')
  small.width = tw
  small.height = th
  const smallCtx = small.getContext('2d')
  if (!smallCtx) return
  smallCtx.imageSmoothingEnabled = true
  smallCtx.drawImage(snapshot, sx, sy, sw, sh, 0, 0, tw, th)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(small, 0, 0, tw, th, sx, sy, sw, sh)
  ctx.imageSmoothingEnabled = true
}

// Draw one redaction box onto the canvas. Reads from a snapshot of the current
// canvas so overlapping boxes build on each other.
function applyBox(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, box: Redaction, scale: number) {
  const sx = box.x * scale
  const sy = box.y * scale
  const sw = Math.max(1, box.w * scale)
  const sh = Math.max(1, box.h * scale)
  if (sw < 1 || sh < 1) return

  const snapshot = document.createElement('canvas')
  snapshot.width = canvas.width
  snapshot.height = canvas.height
  const snapCtx = snapshot.getContext('2d')
  if (!snapCtx) return
  snapCtx.drawImage(canvas, 0, 0)

  ctx.save()
  ctx.beginPath()
  ctx.rect(sx, sy, sw, sh)
  ctx.clip()

  if (box.mode === 'solid') {
    ctx.fillStyle = SOLID_COLOR
    ctx.fillRect(sx, sy, sw, sh)
  } else if (box.mode === 'blur') {
    const radius = Math.max(1, box.strength * scale)
    ctx.filter = `blur(${radius}px)`
    ctx.drawImage(snapshot, 0, 0)
    ctx.filter = 'none'
  } else {
    const pixel = Math.max(2, box.strength * scale)
    drawMosaicRect(ctx, snapshot, sx, sy, sw, sh, pixel)
  }
  ctx.restore()
}

// Draw a free-hand brush stroke. A mask of circles and round lines keeps only
// the brushed pixels; inside that mask the chosen effect is applied.
function applyStroke(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, stroke: BrushStroke, scale: number) {
  const points = stroke.points.map((point) => ({ x: point.x * scale, y: point.y * scale }))
  if (points.length === 0) return
  const radius = Math.max(1, (stroke.size * scale) / 2)

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    if (point.x < minX) minX = point.x
    if (point.y < minY) minY = point.y
    if (point.x > maxX) maxX = point.x
    if (point.y > maxY) maxY = point.y
  }
  const blurPad = stroke.mode === 'blur' ? Math.max(1, stroke.strength * scale) * 2 : 0
  const pad = radius + blurPad + 1
  minX = Math.max(0, Math.floor(minX - pad))
  minY = Math.max(0, Math.floor(minY - pad))
  maxX = Math.min(canvas.width, Math.ceil(maxX + pad))
  maxY = Math.min(canvas.height, Math.ceil(maxY + pad))
  const bw = maxX - minX
  const bh = maxY - minY
  if (bw < 1 || bh < 1) return

  const snapshot = document.createElement('canvas')
  snapshot.width = canvas.width
  snapshot.height = canvas.height
  const snapCtx = snapshot.getContext('2d')
  if (!snapCtx) return
  snapCtx.drawImage(canvas, 0, 0)

  // Brush mask (black where the brush touched).
  const mask = document.createElement('canvas')
  mask.width = bw
  mask.height = bh
  const mctx = mask.getContext('2d')
  if (!mctx) return
  mctx.translate(-minX, -minY)
  mctx.fillStyle = '#000'
  mctx.strokeStyle = '#000'
  mctx.lineWidth = radius * 2
  mctx.lineCap = 'round'
  mctx.lineJoin = 'round'
  mctx.beginPath()
  mctx.arc(points[0].x, points[0].y, radius, 0, Math.PI * 2)
  mctx.fill()
  if (points.length > 1) {
    mctx.beginPath()
    mctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i += 1) mctx.lineTo(points[i].x, points[i].y)
    mctx.stroke()
    mctx.beginPath()
    mctx.arc(points[points.length - 1].x, points[points.length - 1].y, radius, 0, Math.PI * 2)
    mctx.fill()
  }

  // Effect layer over the padded box, then cut to the brush mask.
  const layer = document.createElement('canvas')
  layer.width = bw
  layer.height = bh
  const lctx = layer.getContext('2d')
  if (!lctx) return
  if (stroke.mode === 'solid') {
    lctx.fillStyle = SOLID_COLOR
    lctx.fillRect(0, 0, bw, bh)
  } else if (stroke.mode === 'blur') {
    const blurRadius = Math.max(1, stroke.strength * scale)
    lctx.filter = `blur(${blurRadius}px)`
    lctx.drawImage(snapshot, minX, minY, bw, bh, 0, 0, bw, bh)
    lctx.filter = 'none'
  } else {
    const pixel = Math.max(2, stroke.strength * scale)
    drawMosaicRect(lctx, snapshot, minX, minY, bw, bh, pixel)
  }
  lctx.globalCompositeOperation = 'destination-in'
  lctx.drawImage(mask, 0, 0)
  lctx.globalCompositeOperation = 'source-over'

  ctx.save()
  ctx.drawImage(layer, minX, minY)
  ctx.restore()
}

// Render the image at `scale` with every box and brush stroke applied.
export function renderImage(
  image: HTMLImageElement,
  boxes: Redaction[],
  strokes: BrushStroke[],
  scale: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  for (const box of boxes) applyBox(canvas, ctx, box, scale)
  for (const stroke of strokes) applyStroke(canvas, ctx, stroke, scale)
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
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

export async function exportBlob(
  image: HTMLImageElement,
  boxes: Redaction[],
  strokes: BrushStroke[],
  format: ExportFormat,
  quality: number,
): Promise<Blob> {
  const rendered = renderImage(image, boxes, strokes, 1)
  const meta = FORMATS.find((entry) => entry.key === format) ?? FORMATS[0]
  let target = rendered
  if (format === 'jpeg') {
    // JPG has no transparency; fill with white first.
    const flat = document.createElement('canvas')
    flat.width = rendered.width
    flat.height = rendered.height
    const ctx = flat.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, flat.width, flat.height)
      ctx.drawImage(rendered, 0, 0)
    }
    target = flat
  }
  return canvasToBlob(target, meta.mime, format === 'png' ? undefined : quality)
}

export function baseName(name: string): string {
  return name.replace(/\.[^./\\]+$/, '') || 'image'
}
