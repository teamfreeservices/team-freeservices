// Unit tables, number formatting and time helpers for UnitFlow.

export type Unit = {
  id: string
  name: string
  symbol: string
  // Value of one unit in the base unit (meters, kilograms, bytes, seconds…).
  factor: number
}

export type Category = {
  id: string
  name: string
  units: Unit[]
  temperature?: boolean
}

export const CATEGORIES: Category[] = [
  {
    id: 'length',
    name: 'Length',
    units: [
      { id: 'mm', name: 'Millimeter', symbol: 'mm', factor: 0.001 },
      { id: 'cm', name: 'Centimeter', symbol: 'cm', factor: 0.01 },
      { id: 'm', name: 'Meter', symbol: 'm', factor: 1 },
      { id: 'km', name: 'Kilometer', symbol: 'km', factor: 1000 },
      { id: 'in', name: 'Inch', symbol: 'in', factor: 0.0254 },
      { id: 'ft', name: 'Foot', symbol: 'ft', factor: 0.3048 },
      { id: 'yd', name: 'Yard', symbol: 'yd', factor: 0.9144 },
      { id: 'mi', name: 'Mile', symbol: 'mi', factor: 1609.344 },
      { id: 'ja', name: 'Korean ja (자)', symbol: '자', factor: 0.3030303 },
    ],
  },
  {
    id: 'weight',
    name: 'Weight',
    units: [
      { id: 'mg', name: 'Milligram', symbol: 'mg', factor: 0.000001 },
      { id: 'g', name: 'Gram', symbol: 'g', factor: 0.001 },
      { id: 'kg', name: 'Kilogram', symbol: 'kg', factor: 1 },
      { id: 't', name: 'Metric ton', symbol: 't', factor: 1000 },
      { id: 'oz', name: 'Ounce', symbol: 'oz', factor: 0.028349523125 },
      { id: 'lb', name: 'Pound', symbol: 'lb', factor: 0.45359237 },
      { id: 'geun', name: 'Korean geun (근)', symbol: '근', factor: 0.6 },
    ],
  },
  {
    id: 'data',
    name: 'Data size',
    units: [
      { id: 'bit', name: 'Bit', symbol: 'bit', factor: 0.125 },
      { id: 'b', name: 'Byte', symbol: 'B', factor: 1 },
      { id: 'kb', name: 'Kilobyte', symbol: 'KB', factor: 1024 },
      { id: 'mb', name: 'Megabyte', symbol: 'MB', factor: 1024 ** 2 },
      { id: 'gb', name: 'Gigabyte', symbol: 'GB', factor: 1024 ** 3 },
      { id: 'tb', name: 'Terabyte', symbol: 'TB', factor: 1024 ** 4 },
      { id: 'pb', name: 'Petabyte', symbol: 'PB', factor: 1024 ** 5 },
    ],
  },
  {
    id: 'temperature',
    name: 'Temperature',
    temperature: true,
    units: [
      { id: 'c', name: 'Celsius', symbol: '°C', factor: 1 },
      { id: 'f', name: 'Fahrenheit', symbol: '°F', factor: 1 },
      { id: 'k', name: 'Kelvin', symbol: 'K', factor: 1 },
    ],
  },
  {
    id: 'volume',
    name: 'Volume',
    units: [
      { id: 'ml', name: 'Milliliter', symbol: 'mL', factor: 0.001 },
      { id: 'l', name: 'Liter', symbol: 'L', factor: 1 },
      { id: 'm3', name: 'Cubic meter', symbol: 'm³', factor: 1000 },
      { id: 'tsp', name: 'Teaspoon (US)', symbol: 'tsp', factor: 0.00492892159375 },
      { id: 'tbsp', name: 'Tablespoon (US)', symbol: 'tbsp', factor: 0.01478676478125 },
      { id: 'cup', name: 'Cup (US)', symbol: 'cup', factor: 0.2365882365 },
      { id: 'floz', name: 'Fluid ounce (US)', symbol: 'fl oz', factor: 0.0295735295625 },
      { id: 'gal', name: 'Gallon (US)', symbol: 'gal', factor: 3.785411784 },
    ],
  },
  {
    id: 'speed',
    name: 'Speed',
    units: [
      { id: 'mps', name: 'Meter per second', symbol: 'm/s', factor: 1 },
      { id: 'kmh', name: 'Kilometer per hour', symbol: 'km/h', factor: 1 / 3.6 },
      { id: 'mph', name: 'Mile per hour', symbol: 'mph', factor: 0.44704 },
      { id: 'kn', name: 'Knot', symbol: 'kn', factor: 0.514444444444 },
      { id: 'fps', name: 'Foot per second', symbol: 'ft/s', factor: 0.3048 },
    ],
  },
  {
    id: 'time',
    name: 'Time',
    units: [
      { id: 'ms', name: 'Millisecond', symbol: 'ms', factor: 0.001 },
      { id: 's', name: 'Second', symbol: 's', factor: 1 },
      { id: 'min', name: 'Minute', symbol: 'min', factor: 60 },
      { id: 'h', name: 'Hour', symbol: 'h', factor: 3600 },
      { id: 'd', name: 'Day', symbol: 'day', factor: 86400 },
      { id: 'wk', name: 'Week', symbol: 'week', factor: 604800 },
    ],
  },
  {
    id: 'area',
    name: 'Area',
    units: [
      { id: 'cm2', name: 'Square centimeter', symbol: 'cm²', factor: 0.0001 },
      { id: 'm2', name: 'Square meter', symbol: 'm²', factor: 1 },
      { id: 'pyeong', name: 'Pyeong (평)', symbol: '평', factor: 3.305785 },
      { id: 'ft2', name: 'Square foot', symbol: 'ft²', factor: 0.09290304 },
      { id: 'yd2', name: 'Square yard', symbol: 'yd²', factor: 0.83612736 },
      { id: 'ha', name: 'Hectare', symbol: 'ha', factor: 10000 },
      { id: 'acre', name: 'Acre', symbol: 'acre', factor: 4046.8564224 },
      { id: 'km2', name: 'Square kilometer', symbol: 'km²', factor: 1000000 },
    ],
  },
]

export function convertValue(value: number, from: Unit, to: Unit, temperature: boolean): number {
  if (!temperature) return (value * from.factor) / to.factor
  // Convert to Celsius first, then to the target unit.
  let celsius = value
  if (from.id === 'f') celsius = ((value - 32) * 5) / 9
  else if (from.id === 'k') celsius = value - 273.15
  if (to.id === 'f') return (celsius * 9) / 5 + 32
  if (to.id === 'k') return celsius + 273.15
  return celsius
}

// Friendly text with thousands separators. Empty string for non-finite values.
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e15 || abs < 1e-7) {
    return value
      .toExponential(6)
      .replace(/\.?0+e/, 'e')
      .replace('e+', 'e')
  }
  const rounded = Number(value.toPrecision(9))
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 8 })
}

// Plain number text that is easy to copy and paste into code.
export function plainNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e15 || abs < 1e-7) return value.toExponential(6).replace(/\.?0+e/, 'e')
  return String(Number(value.toPrecision(10)))
}

// Parse a typed number. Accepts commas, spaces and a leading minus.
export function parseTypedNumber(raw: string): number | null {
  const cleaned = raw.replace(/[,\s_]/g, '')
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return null
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(cleaned)) return null
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

// ---- Base conversion (uses BigInt so large numbers stay exact) ----

export const BASES = [2, 8, 10, 16] as const
export type Base = (typeof BASES)[number]

export const BASE_LABELS: Record<Base, string> = {
  2: 'Binary',
  8: 'Octal',
  10: 'Decimal',
  16: 'Hex',
}

const DIGITS = '0123456789abcdef'

export function parseInBase(raw: string, base: number): bigint | null {
  let text = raw.trim().replace(/[\s_]/g, '').toLowerCase()
  if (!text) return null
  let negative = false
  if (text.startsWith('-')) {
    negative = true
    text = text.slice(1)
  } else if (text.startsWith('+')) {
    text = text.slice(1)
  }
  if (base === 16 && text.startsWith('0x')) text = text.slice(2)
  else if (base === 2 && text.startsWith('0b')) text = text.slice(2)
  else if (base === 8 && text.startsWith('0o')) text = text.slice(2)
  if (!text) return null
  let result = 0n
  for (const char of text) {
    const value = DIGITS.indexOf(char)
    if (value < 0 || value >= base) return null
    result = result * BigInt(base) + BigInt(value)
  }
  return negative ? -result : result
}

export function formatInBase(value: bigint, base: number): string {
  const text = value.toString(base)
  return base === 16 ? text.toUpperCase() : text
}

// ---- Unix timestamp helpers ----

export function toLocalInput(ms: number): string {
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}`
}

// Accepts Unix seconds, Unix milliseconds, or a date string like 2026-12-26 09:30.
export function parseTimestamp(raw: string): number | null {
  const text = raw.trim()
  if (!text) return null
  if (/^-?\d+$/.test(text)) {
    const value = Number(text)
    if (!Number.isFinite(value)) return null
    const digits = text.replace('-', '').length
    return digits >= 12 ? value : value * 1000
  }
  const parsed = Date.parse(text)
  return Number.isFinite(parsed) ? parsed : null
}

export function formatRelative(ms: number, now = Date.now()): string {
  const diff = ms - now
  const abs = Math.abs(diff)
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000000],
    ['month', 2592000000],
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
    ['second', 1000],
  ]
  for (const [unit, size] of units) {
    if (abs >= size || unit === 'second') {
      const value = Math.round(diff / size)
      return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(value, unit)
    }
  }
  return 'now'
}
