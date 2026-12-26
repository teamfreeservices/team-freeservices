// Minimal pure TypeScript QR Code encoder.
// Byte mode, UTF-8, error correction level M, versions 1-15, mask 0.
// No network, no dependencies. The output is a plain module matrix.

type VersionInfo = {
  totalCodewords: number
  ecPerBlock: number
  numBlocks: number
}

// Versions 1-15, error correction level M.
const VERSIONS: VersionInfo[] = [
  { totalCodewords: 26, ecPerBlock: 10, numBlocks: 1 }, // 1
  { totalCodewords: 44, ecPerBlock: 16, numBlocks: 1 }, // 2
  { totalCodewords: 70, ecPerBlock: 26, numBlocks: 1 }, // 3
  { totalCodewords: 100, ecPerBlock: 18, numBlocks: 2 }, // 4
  { totalCodewords: 134, ecPerBlock: 24, numBlocks: 2 }, // 5
  { totalCodewords: 172, ecPerBlock: 16, numBlocks: 4 }, // 6
  { totalCodewords: 196, ecPerBlock: 18, numBlocks: 4 }, // 7
  { totalCodewords: 242, ecPerBlock: 22, numBlocks: 4 }, // 8
  { totalCodewords: 292, ecPerBlock: 22, numBlocks: 5 }, // 9
  { totalCodewords: 346, ecPerBlock: 26, numBlocks: 5 }, // 10
  { totalCodewords: 404, ecPerBlock: 30, numBlocks: 5 }, // 11
  { totalCodewords: 466, ecPerBlock: 22, numBlocks: 8 }, // 12
  { totalCodewords: 532, ecPerBlock: 22, numBlocks: 9 }, // 13
  { totalCodewords: 581, ecPerBlock: 24, numBlocks: 9 }, // 14
  { totalCodewords: 655, ecPerBlock: 24, numBlocks: 10 }, // 15
]

const ALIGN_POSITIONS: number[][] = [
  [], // 1
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
]

const MAX_VERSION = 15
const MAX_BYTES = (() => {
  const info = VERSIONS[MAX_VERSION - 1]
  const dataCodewords = info.totalCodewords - info.ecPerBlock * info.numBlocks
  return Math.floor((dataCodewords * 8 - 4 - 16) / 8)
})()

export const QR_MAX_BYTES = MAX_BYTES

// ---- GF(256) arithmetic for Reed-Solomon (primitive polynomial 0x11D) ----

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let value = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = value
    GF_LOG[value] = i
    value <<= 1
    if (value & 0x100) value ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGenerator(degree: number): Uint8Array {
  let gen = new Uint8Array([1])
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(gen.length + 1)
    const factor = GF_EXP[i]
    for (let j = 0; j < gen.length; j += 1) {
      next[j] ^= gen[j]
      next[j + 1] ^= gfMul(gen[j], factor)
    }
    gen = next
  }
  return gen
}

function rsEncode(data: Uint8Array, ecLength: number, generator: Uint8Array): Uint8Array {
  const remainder = new Uint8Array(ecLength)
  for (const byte of data) {
    const factor = byte ^ remainder[0]
    remainder.copyWithin(0, 1)
    remainder[ecLength - 1] = 0
    if (factor !== 0) {
      for (let j = 0; j < ecLength; j += 1) {
        remainder[j] ^= gfMul(generator[j + 1], factor)
      }
    }
  }
  return remainder
}

// ---- Bit helpers ----

class BitBuffer {
  bits: number[] = []
  append(value: number, length: number) {
    for (let i = length - 1; i >= 0; i -= 1) this.bits.push((value >>> i) & 1)
  }
}

function buildCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const info = VERSIONS[version - 1]
  const dataCodewords = info.totalCodewords - info.ecPerBlock * info.numBlocks
  const buffer = new BitBuffer()
  buffer.append(0b0100, 4) // byte mode
  buffer.append(bytes.length, version <= 9 ? 8 : 16)
  for (const byte of bytes) buffer.append(byte, 8)
  const capacityBits = dataCodewords * 8
  const terminator = Math.min(4, capacityBits - buffer.bits.length)
  for (let i = 0; i < terminator; i += 1) buffer.bits.push(0)
  while (buffer.bits.length % 8 !== 0) buffer.bits.push(0)

  const codewords: number[] = []
  for (let i = 0; i < buffer.bits.length; i += 8) {
    let byte = 0
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | buffer.bits[i + j]
    codewords.push(byte)
  }
  const pads = [0xec, 0x11]
  let padIndex = 0
  while (codewords.length < dataCodewords) {
    codewords.push(pads[padIndex % 2])
    padIndex += 1
  }

  // Split into blocks, compute EC, then interleave.
  const numBlocks = info.numBlocks
  const shortLength = Math.floor(dataCodewords / numBlocks)
  const numLong = dataCodewords % numBlocks
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  const generator = rsGenerator(info.ecPerBlock)
  let offset = 0
  for (let i = 0; i < numBlocks; i += 1) {
    const blockLength = shortLength + (i >= numBlocks - numLong ? 1 : 0)
    const block = Uint8Array.from(codewords.slice(offset, offset + blockLength))
    offset += blockLength
    dataBlocks.push(block)
    ecBlocks.push(rsEncode(block, info.ecPerBlock, generator))
  }

  const out: number[] = []
  const maxDataLength = shortLength + (numLong > 0 ? 1 : 0)
  for (let i = 0; i < maxDataLength; i += 1) {
    for (const block of dataBlocks) if (i < block.length) out.push(block[i])
  }
  for (let i = 0; i < info.ecPerBlock; i += 1) {
    for (const block of ecBlocks) out.push(block[i])
  }
  return Uint8Array.from(out)
}

// ---- Format and version information ----

function formatBits(mask: number): number {
  // Error correction level M has format bits 00.
  const data = (0b00 << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  return ((data << 10) | rem) ^ 0x5412
}

function versionBits(version: number): number {
  let rem = version
  for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  return (version << 12) | rem
}

// ---- Matrix drawing ----

export type QrMatrix = {
  version: number
  size: number
  // modules[y][x] is true for a dark module.
  modules: boolean[][]
}

export function encodeQr(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text)
  if (bytes.length === 0) throw new Error('Nothing to encode.')
  if (bytes.length > MAX_BYTES) throw new Error(`Text is too long. Max is ${MAX_BYTES} bytes.`)

  let version = 0
  for (let v = 1; v <= MAX_VERSION; v += 1) {
    const info = VERSIONS[v - 1]
    const dataCodewords = info.totalCodewords - info.ecPerBlock * info.numBlocks
    const headerBits = 4 + (v <= 9 ? 8 : 16)
    if (headerBits + bytes.length * 8 <= dataCodewords * 8) {
      version = v
      break
    }
  }
  if (version === 0) throw new Error(`Text is too long. Max is ${MAX_BYTES} bytes.`)

  const codewords = buildCodewords(bytes, version)
  const size = version * 4 + 17
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))

  const setFn = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    modules[y][x] = dark
    isFunction[y][x] = true
  }

  // Finder patterns and separators.
  const centers: [number, number][] = [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]
  for (const [cx, cy] of centers) {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy))
        setFn(cx + dx, cy + dy, dist === 3 || dist <= 1)
      }
    }
  }

  // Timing patterns.
  for (let i = 8; i <= size - 9; i += 1) {
    setFn(i, 6, i % 2 === 0)
    setFn(6, i, i % 2 === 0)
  }

  // Alignment patterns.
  const positions = ALIGN_POSITIONS[version - 1]
  for (const ax of positions) {
    for (const ay of positions) {
      const isCorner =
        (ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)
      if (isCorner) continue
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
        }
      }
    }
  }

  // Format information (mask 0).
  const mask = 0
  const fbits = formatBits(mask)
  const getFormatBit = (i: number) => ((fbits >>> i) & 1) !== 0
  for (let i = 0; i <= 5; i += 1) setFn(8, i, getFormatBit(i))
  setFn(8, 7, getFormatBit(6))
  setFn(8, 8, getFormatBit(7))
  setFn(7, 8, getFormatBit(8))
  for (let i = 9; i < 15; i += 1) setFn(14 - i, 8, getFormatBit(i))
  for (let i = 0; i < 8; i += 1) setFn(size - 1 - i, 8, getFormatBit(i))
  for (let i = 8; i < 15; i += 1) setFn(8, size - 15 + i, getFormatBit(i))
  setFn(8, size - 8, true) // dark module

  // Version information (versions 7+).
  if (version >= 7) {
    const vbits = versionBits(version)
    const getVersionBit = (i: number) => ((vbits >>> i) & 1) !== 0
    for (let i = 0; i < 18; i += 1) {
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      setFn(a, b, getVersionBit(i))
      setFn(b, a, getVersionBit(i))
    }
  }

  // Place data bits in two-column zigzag, skipping the timing column.
  const totalBits = codewords.length * 8
  let bitIndex = 0
  const nextBit = (): boolean => {
    if (bitIndex >= totalBits) return false
    const byte = codewords[bitIndex >>> 3]
    const bit = (byte >>> (7 - (bitIndex & 7))) & 1
    bitIndex += 1
    return bit === 1
  }
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert += 1) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert
      for (let j = 0; j < 2; j += 1) {
        const x = right - j
        if (isFunction[y][x]) continue
        let dark = nextBit()
        const maskOn = (x + y) % 2 === 0
        if (maskOn) dark = !dark
        modules[y][x] = dark
      }
    }
  }

  return { version, size, modules }
}

// ---- Rendering helpers ----

export function qrToCanvas(matrix: QrMatrix, pixelSize: number, quiet = 4, dark = '#000000', light = '#ffffff'): HTMLCanvasElement {
  const count = matrix.size + quiet * 2
  const scale = Math.max(1, Math.floor(pixelSize / count))
  const dim = count * scale
  const canvas = document.createElement('canvas')
  canvas.width = dim
  canvas.height = dim
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.fillStyle = light
  ctx.fillRect(0, 0, dim, dim)
  ctx.fillStyle = dark
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (matrix.modules[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale)
    }
  }
  return canvas
}

export function qrToSvg(matrix: QrMatrix, quiet = 4, dark = '#000000', light = '#ffffff'): string {
  const count = matrix.size + quiet * 2
  const parts: string[] = []
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (matrix.modules[y][x]) parts.push(`M${x + quiet} ${y + quiet}h1v1h-1z`)
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${count} ${count}" shape-rendering="crispEdges">` +
    `<rect width="${count}" height="${count}" fill="${light}"/>` +
    `<path d="${parts.join('')}" fill="${dark}"/>` +
    `</svg>`
  )
}

// ---- Payload helpers ----

// Escape special characters for the WIFI: QR format.
function escapeWifi(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1')
}

export function wifiPayload(ssid: string, password: string, security: 'WPA' | 'WEP' | 'nopass', hidden: boolean): string {
  const type = security === 'nopass' ? 'nopass' : security
  let out = `WIFI:T:${type};S:${escapeWifi(ssid)};`
  if (security !== 'nopass' && password) out += `P:${escapeWifi(password)};`
  if (hidden) out += 'H:true;'
  out += ';'
  return out
}
