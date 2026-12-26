// Tiny animated WebP muxer in plain TypeScript.
// Each frame is encoded by the browser as a still WebP image (canvas.toBlob).
// This file copies each still frame's VP8 / VP8L bitstream into ANMF chunks.

function readU32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
}

function writeU32(target: Uint8Array, offset: number, value: number) {
  target[offset] = value & 0xff
  target[offset + 1] = (value >>> 8) & 0xff
  target[offset + 2] = (value >>> 16) & 0xff
  target[offset + 3] = (value >>> 24) & 0xff
}

function writeU24(target: Uint8Array, offset: number, value: number) {
  target[offset] = value & 0xff
  target[offset + 1] = (value >>> 8) & 0xff
  target[offset + 2] = (value >>> 16) & 0xff
}

function fourCC(text: string): string {
  return text
}

// Returns the raw VP8 / VP8L chunk (header, payload and padding) from a still WebP file.
function extractBitstreamChunk(file: Uint8Array): Uint8Array {
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...file.subarray(start, start + length))
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP') {
    throw new Error('The browser did not return a WebP frame.')
  }
  let offset = 12
  while (offset + 8 <= file.length) {
    const tag = ascii(offset, 4)
    const size = readU32(file, offset + 4)
    const end = offset + 8 + size + (size % 2)
    if (tag === 'VP8 ' || tag === 'VP8L') {
      return file.subarray(offset, Math.min(end, file.length))
    }
    offset = end
  }
  throw new Error('Could not read the WebP frame data.')
}

function makeChunk(tag: string, data: Uint8Array): Uint8Array {
  const padded = data.length + (data.length % 2)
  const out = new Uint8Array(8 + padded)
  for (let i = 0; i < 4; i += 1) out[i] = tag.charCodeAt(i)
  writeU32(out, 4, data.length)
  out.set(data, 8)
  return out
}

export function encodeAnimatedWebp(
  frames: Uint8Array[],
  width: number,
  height: number,
  durationMs: number,
): Uint8Array {
  if (frames.length === 0) throw new Error('No frames to encode.')

  // VP8X: animation flag (0x02), canvas size.
  const vp8x = new Uint8Array(10)
  vp8x[0] = 0x02
  writeU24(vp8x, 4, width - 1)
  writeU24(vp8x, 7, height - 1)
  const parts: Uint8Array[] = [makeChunk(fourCC('VP8X'), vp8x)]

  // ANIM: transparent-free background color (0), loop forever (0).
  parts.push(makeChunk('ANIM', new Uint8Array(6)))

  for (const frame of frames) {
    const bitstream = extractBitstreamChunk(frame)
    const anmf = new Uint8Array(16)
    // x = 0, y = 0, width - 1, height - 1, duration, flags.
    writeU24(anmf, 0, 0)
    writeU24(anmf, 3, 0)
    writeU24(anmf, 6, width - 1)
    writeU24(anmf, 9, height - 1)
    writeU24(anmf, 12, durationMs)
    anmf[15] = 0x02 // do not blend, no disposal (full frames)
    const payload = new Uint8Array(anmf.length + bitstream.length)
    payload.set(anmf, 0)
    payload.set(bitstream, anmf.length)
    parts.push(makeChunk('ANMF', payload))
  }

  let bodyLength = 0
  for (const part of parts) bodyLength += part.length
  const out = new Uint8Array(12 + bodyLength)
  out.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  writeU32(out, 4, 4 + bodyLength)
  out.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  let offset = 12
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
