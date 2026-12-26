import { PDFDocument } from 'pdf-lib'
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** index
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function baseName(name: string): string {
  return name.replace(/\.pdf$/i, '') || 'document'
}

export async function readBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer())
}

function friendlyPdfError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/encrypt|password/i.test(message)) return 'This PDF is locked with a password. Unlock it first.'
  if (/No PDF header|Invalid PDF|Failed to parse/i.test(message)) return 'This file is not a valid PDF.'
  return message || 'Could not read this PDF.'
}

export async function countPages(bytes: Uint8Array): Promise<number> {
  try {
    const doc = await PDFDocument.load(bytes.slice(), { updateMetadata: false })
    return doc.getPageCount()
  } catch (error) {
    throw new Error(friendlyPdfError(error))
  }
}

export async function mergePdfs(files: { bytes: Uint8Array }[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  for (const file of files) {
    let source
    try {
      source = await PDFDocument.load(file.bytes.slice(), { updateMetadata: false })
    } catch (error) {
      throw new Error(friendlyPdfError(error))
    }
    const pages = await out.copyPages(source, source.getPageIndices())
    for (const page of pages) out.addPage(page)
  }
  out.setProducer('PDFKit')
  out.setCreator('PDFKit (Team FREESERVICES)')
  return out.save()
}

/** Parses "1-3, 5, 8-10" into 0-based page indexes, in the given order. */
export function parseRanges(spec: string, pageCount: number): { pages: number[]; error: string } {
  const value = spec.trim()
  if (!value) return { pages: [], error: '' }
  const pages: number[] = []
  for (const rawPart of value.split(',')) {
    const part = rawPart.trim()
    if (!part) continue
    const match = /^(\d+)\s*-\s*(\d+)$/.exec(part)
    if (match) {
      const start = Number(match[1])
      const end = Number(match[2])
      if (start < 1 || end < 1 || start > pageCount || end > pageCount) {
        return { pages: [], error: `Pages must be between 1 and ${pageCount}.` }
      }
      if (start > end) return { pages: [], error: `Range "${part}" is backwards.` }
      for (let page = start; page <= end; page += 1) pages.push(page - 1)
      continue
    }
    if (/^\d+$/.test(part)) {
      const page = Number(part)
      if (page < 1 || page > pageCount) return { pages: [], error: `Page ${page} does not exist. This PDF has ${pageCount} pages.` }
      pages.push(page - 1)
      continue
    }
    return { pages: [], error: `Could not read "${part}". Use numbers like 1-3, 5.` }
  }
  if (pages.length === 0) return { pages: [], error: 'Enter at least one page.' }
  return { pages, error: '' }
}

export async function extractPages(bytes: Uint8Array, pageIndexes: number[]): Promise<Uint8Array> {
  let source
  try {
    source = await PDFDocument.load(bytes.slice(), { updateMetadata: false })
  } catch (error) {
    throw new Error(friendlyPdfError(error))
  }
  const out = await PDFDocument.create()
  const copied = await out.copyPages(source, pageIndexes)
  for (const page of copied) out.addPage(page)
  out.setProducer('PDFKit')
  out.setCreator('PDFKit (Team FREESERVICES)')
  return out.save()
}

export type LoadedPdf = { doc: PDFDocumentProxy; loadingTask: pdfjsLib.PDFDocumentLoadingTask }

export async function openPdfWithPdfJs(bytes: Uint8Array): Promise<LoadedPdf> {
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() })
  try {
    const doc = await loadingTask.promise
    return { doc, loadingTask }
  } catch (error) {
    void loadingTask.destroy()
    throw new Error(friendlyPdfError(error))
  }
}

export async function renderPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  scale: number,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const page = await doc.getPage(pageNumber)
  const viewport = page.getViewport({ scale })
  // Keep very large pages within a safe canvas size.
  const maxSide = 6000
  const factor = Math.min(1, maxSide / Math.max(viewport.width, viewport.height))
  const finalViewport = factor < 1 ? page.getViewport({ scale: scale * factor }) : viewport
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(finalViewport.width))
  canvas.height = Math.max(1, Math.floor(finalViewport.height))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Your browser could not create a canvas.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: context, viewport: finalViewport, background: '#ffffff' }).promise
  page.cleanup()
  return { canvas, width: canvas.width, height: canvas.height }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Could not create the image.'))
      },
      type,
      quality,
    )
  })
}
