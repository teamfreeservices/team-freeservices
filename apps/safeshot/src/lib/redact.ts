export type RedactionMode = 'blur' | 'mosaic'

export type Redaction = {
  id: string
  x: number
  y: number
  w: number
  h: number
  mode: RedactionMode
  strength: number
}

export type ExportFormat = 'png' | 'jpeg' | 'webp'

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

  if (box.mode === 'blur') {
    const radius = Math.max(1, box.strength * scale)
    ctx.filter = `blur(${radius}px)`
    ctx.drawImage(snapshot, 0, 0)
    ctx.filter = 'none'
  } else {
    const pixel = Math.max(2, box.strength * scale)
    const tw = Math.max(1, Math.round(sw / pixel))
    const th = Math.max(1, Math.round(sh / pixel))
    const small = document.createElement('canvas')
    small.width = tw
    small.height = th
    const smallCtx = small.getContext('2d')
    if (smallCtx) {
      smallCtx.imageSmoothingEnabled = true
      smallCtx.drawImage(snapshot, sx, sy, sw, sh, 0, 0, tw, th)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small, 0, 0, tw, th, sx, sy, sw, sh)
      ctx.imageSmoothingEnabled = true
    }
  }
  ctx.restore()
}

// Render the image at `scale` with every box applied, in order.
export function renderImage(
  image: HTMLImageElement,
  boxes: Redaction[],
  scale: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  for (const box of boxes) applyBox(canvas, ctx, box, scale)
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
  format: ExportFormat,
  quality: number,
): Promise<Blob> {
  const rendered = renderImage(image, boxes, 1)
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
