// Tiny GIF89a encoder in plain TypeScript.
// Adapted from Team FREESERVICES ClipRec (apps/cliprec/src/lib/gif.ts).
// Uses a fixed 6x6x6 color palette (216 colors) and a standard GIF LZW encoder.
// No dependencies and no network: all frames are encoded in the browser.

const LEVELS = [0, 51, 102, 153, 204, 255]

// Map an RGB pixel to a palette index: r*36 + g*6 + b (each channel 0..5).
function quantizeIndex(r: number, g: number, b: number): number {
  return Math.round(r / 51) * 36 + Math.round(g / 51) * 6 + Math.round(b / 51)
}

function buildPalette(): Uint8Array {
  const palette = new Uint8Array(256 * 3)
  for (let r = 0; r < 6; r += 1) {
    for (let g = 0; g < 6; g += 1) {
      for (let b = 0; b < 6; b += 1) {
        const index = r * 36 + g * 6 + b
        palette[index * 3] = LEVELS[r]
        palette[index * 3 + 1] = LEVELS[g]
        palette[index * 3 + 2] = LEVELS[b]
      }
    }
  }
  return palette
}

// GIF LZW: min code size 8, clear code 256, end code 257.
// Code width grows when the next free code passes the current max code,
// matching the decoder's one-step-delayed table growth.
function lzwEncode(indices: Uint8Array): Uint8Array {
  const clearCode = 256
  const eoiCode = 257
  const out: number[] = []
  let bitBuffer = 0
  let bitCount = 0
  let codeSize = 9
  let maxCode = 511
  let nextCode = 258
  const dictionary = new Map<number, number>()

  const emit = (code: number) => {
    bitBuffer |= code << bitCount
    bitCount += codeSize
    while (bitCount >= 8) {
      out.push(bitBuffer & 0xff)
      bitBuffer >>= 8
      bitCount -= 8
    }
    if (nextCode > maxCode && codeSize < 12) {
      codeSize += 1
      maxCode = codeSize === 12 ? 4095 : (1 << codeSize) - 1
    }
  }

  emit(clearCode)
  if (indices.length === 0) {
    emit(eoiCode)
  } else {
    let prefix = indices[0]
    for (let i = 1; i < indices.length; i += 1) {
      const char = indices[i]
      const key = (prefix << 8) | char
      const found = dictionary.get(key)
      if (found !== undefined) {
        prefix = found
        continue
      }
      emit(prefix)
      if (nextCode < 4096) {
        dictionary.set(key, nextCode)
        nextCode += 1
      } else {
        emit(clearCode)
        dictionary.clear()
        nextCode = 258
        codeSize = 9
        maxCode = 511
      }
      prefix = char
    }
    emit(prefix)
    emit(eoiCode)
  }
  if (bitCount > 0) out.push(bitBuffer & 0xff)
  return Uint8Array.from(out)
}

export function encodeGif(
  frames: Uint8ClampedArray[],
  width: number,
  height: number,
  delayCentiseconds = 10,
): Uint8Array {
  const out: number[] = []
  const pushString = (text: string) => {
    for (let i = 0; i < text.length; i += 1) out.push(text.charCodeAt(i))
  }
  const pushShort = (value: number) => {
    out.push(value & 0xff, (value >> 8) & 0xff)
  }

  pushString('GIF89a')
  pushShort(width)
  pushShort(height)
  out.push(0xf7, 0, 0) // global color table, 256 entries

  const palette = buildPalette()
  for (let i = 0; i < palette.length; i += 1) out.push(palette[i])

  // Loop forever.
  out.push(0x21, 0xff, 0x0b)
  pushString('NETSCAPE2.0')
  out.push(0x03, 0x01, 0x00, 0x00, 0x00)

  const pixelTotal = width * height
  for (const frame of frames) {
    // Graphic control extension: disposal 1, delay, transparent index, terminator.
    out.push(0x21, 0xf9, 0x04, 0x04)
    pushShort(delayCentiseconds)
    out.push(0x00, 0x00)
    // Image descriptor.
    out.push(0x2c)
    pushShort(0)
    pushShort(0)
    pushShort(width)
    pushShort(height)
    out.push(0x00)

    const indices = new Uint8Array(pixelTotal)
    for (let p = 0; p < pixelTotal; p += 1) {
      const offset = p * 4
      indices[p] = quantizeIndex(frame[offset], frame[offset + 1], frame[offset + 2])
    }
    out.push(8) // LZW minimum code size
    const compressed = lzwEncode(indices)
    for (let i = 0; i < compressed.length; i += 255) {
      const chunk = compressed.subarray(i, Math.min(i + 255, compressed.length))
      out.push(chunk.length)
      for (let j = 0; j < chunk.length; j += 1) out.push(chunk[j])
    }
    out.push(0x00) // block terminator
  }
  out.push(0x3b) // trailer
  return Uint8Array.from(out)
}
