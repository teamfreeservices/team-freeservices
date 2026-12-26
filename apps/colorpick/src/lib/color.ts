// Color conversions, Tailwind matching and palette suggestions.

import { TAILWIND_COLORS } from './tailwindPalette'

export type RGB = { r: number; g: number; b: number }
export type HSL = { h: number; s: number; l: number }

export function normalizeHex(input: string): string | null {
  let text = input.trim().toLowerCase()
  if (!text) return null
  if (!text.startsWith('#')) text = `#${text}`
  if (/^#[0-9a-f]{3}$/.test(text)) {
    text = '#' + [...text.slice(1)].map((char) => char + char).join('')
  }
  return /^#[0-9a-f]{6}$/.test(text) ? text : null
}

export function hexToRgb(hex: string): RGB | null {
  const normalized = normalizeHex(hex)
  if (!normalized) return null
  const number = parseInt(normalized.slice(1), 16)
  return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 }
}

export function rgbToHex({ r, g, b }: RGB): string {
  const part = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`
}

export function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const delta = max - min
  let h = 0
  let s = 0
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1))
    if (max === rn) h = ((gn - bn) / delta) % 6
    else if (max === gn) h = (bn - rn) / delta + 2
    else h = (rn - gn) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) }
}

export function hslToRgb({ h, s, l }: HSL): RGB {
  const hue = ((h % 360) + 360) % 360
  const sat = Math.max(0, Math.min(100, s)) / 100
  const light = Math.max(0, Math.min(100, l)) / 100
  const c = (1 - Math.abs(2 * light - 1)) * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = light - c / 2
  let rgb: [number, number, number]
  if (hue < 60) rgb = [c, x, 0]
  else if (hue < 120) rgb = [x, c, 0]
  else if (hue < 180) rgb = [0, c, x]
  else if (hue < 240) rgb = [0, x, c]
  else if (hue < 300) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  }
}

export function hexToHsl(hex: string): HSL {
  return rgbToHsl(hexToRgb(hex) ?? { r: 0, g: 0, b: 0 })
}

export function hslToHex(hsl: HSL): string {
  return rgbToHex(hslToRgb(hsl))
}

export function rotateHue(hex: string, degrees: number): string {
  const hsl = hexToHsl(hex)
  return hslToHex({ ...hsl, h: hsl.h + degrees })
}

export function mixHex(a: string, b: string, amount: number): string {
  const ca = hexToRgb(a) ?? { r: 0, g: 0, b: 0 }
  const cb = hexToRgb(b) ?? { r: 0, g: 0, b: 0 }
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * amount,
    g: ca.g + (cb.g - ca.g) * amount,
    b: ca.b + (cb.b - ca.b) * amount,
  })
}

export function cssRgb(hex: string): string {
  const color = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 }
  return `rgb(${color.r}, ${color.g}, ${color.b})`
}

export function cssHsl(hex: string): string {
  const color = hexToHsl(hex)
  return `hsl(${color.h} ${color.s}% ${color.l}%)`
}

export type TailwindMatch = { name: string; hex: string; exact: boolean }

// Closest Tailwind v4 palette color. Uses a weighted RGB distance for a natural match.
export function nearestTailwind(hex: string): TailwindMatch {
  const target = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 }
  let best: TailwindMatch = { name: 'black', hex: '#000000', exact: false }
  let bestDistance = Number.POSITIVE_INFINITY
  for (const entry of TAILWIND_COLORS) {
    const color = hexToRgb(entry.hex)
    if (!color) continue
    const rmean = (target.r + color.r) / 2
    const dr = target.r - color.r
    const dg = target.g - color.g
    const db = target.b - color.b
    const distance = Math.sqrt(
      (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db,
    )
    if (distance < bestDistance) {
      bestDistance = distance
      best = { name: entry.name, hex: entry.hex, exact: distance < 0.5 }
    }
  }
  return best
}

export type Palette = { name: string; hint: string; colors: string[] }

export function buildPalettes(baseHex: string): Palette[] {
  const base = normalizeHex(baseHex) ?? '#000000'
  const hsl = hexToHsl(base)
  return [
    {
      name: 'Complementary',
      hint: 'Opposite on the color wheel',
      colors: [base, rotateHue(base, 180)],
    },
    {
      name: 'Split complementary',
      hint: 'A softer contrast pair',
      colors: [base, rotateHue(base, 150), rotateHue(base, 210)],
    },
    {
      name: 'Triadic',
      hint: 'Three even points on the wheel',
      colors: [base, rotateHue(base, 120), rotateHue(base, 240)],
    },
    {
      name: 'Analogous',
      hint: 'Neighbors on the color wheel',
      colors: [-40, -20, 0, 20, 40].map((offset) => hslToHex({ ...hsl, h: hsl.h + offset })),
    },
    {
      name: 'Tints & shades',
      hint: 'The same hue, lighter and darker',
      colors: [
        mixHex(base, '#ffffff', 0.65),
        mixHex(base, '#ffffff', 0.32),
        base,
        mixHex(base, '#000000', 0.25),
        mixHex(base, '#000000', 0.5),
      ],
    },
  ]
}
