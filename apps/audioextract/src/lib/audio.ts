// Audio decoding and encoding helpers. Everything runs in the browser.

const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000]

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof AudioContext !== 'undefined') return AudioContext
  const legacy = (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return legacy ?? null
}

function floatTo16(value: number): number {
  const s = Math.max(-1, Math.min(1, value))
  return Math.round(s < 0 ? s * 0x8000 : s * 0x7fff)
}

export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const Ctor = getAudioContextCtor()
  if (!Ctor) throw new Error('Audio is not supported in this browser.')
  const ctx = new Ctor()
  try {
    const data = await file.arrayBuffer()
    return await ctx.decodeAudioData(data)
  } catch {
    throw new Error(
      'Could not read the audio in this file. Try MP4, WebM, MP3, WAV or M4A. Some MOV files use an audio format this browser cannot open.',
    )
  } finally {
    void ctx.close().catch(() => {})
  }
}

// MP3 encoders only accept a fixed set of sample rates. Resample other rates to 44.1 kHz.
async function resampleForMp3(buffer: AudioBuffer): Promise<AudioBuffer> {
  if (MP3_RATES.includes(buffer.sampleRate)) return buffer
  const channels = Math.min(2, buffer.numberOfChannels)
  const length = Math.max(1, Math.ceil(buffer.duration * 44100))
  const ctx = new OfflineAudioContext(channels, length, 44100)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(ctx.destination)
  source.start()
  return await ctx.startRendering()
}

function clampRange(buffer: AudioBuffer, startSec: number, endSec: number): { from: number; to: number } {
  const sr = buffer.sampleRate
  const from = Math.max(0, Math.min(buffer.length, Math.floor(startSec * sr)))
  const to = Math.max(from, Math.min(buffer.length, Math.floor(endSec * sr)))
  return { from, to }
}

export function encodeWav(buffer: AudioBuffer, startSec: number, endSec: number): Blob {
  const channels = Math.min(2, buffer.numberOfChannels)
  const sr = buffer.sampleRate
  const { from, to } = clampRange(buffer, startSec, endSec)
  const frames = to - from
  const dataSize = frames * channels * 2
  const out = new ArrayBuffer(44 + dataSize)
  const view = new DataView(out)

  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i))
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, sr, true)
  view.setUint32(28, sr * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, dataSize, true)

  const data = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel))
  let offset = 44
  for (let i = from; i < to; i += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      view.setInt16(offset, floatTo16(data[channel][i]), true)
      offset += 2
    }
  }
  return new Blob([out], { type: 'audio/wav' })
}

export async function encodeMp3(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  kbps: number,
  onProgress?: (progress: number) => void,
): Promise<Blob> {
  const { Mp3Encoder } = await import('@breezystack/lamejs')
  const source = await resampleForMp3(buffer)
  const channels = Math.min(2, source.numberOfChannels)
  const sr = source.sampleRate
  const { from, to } = clampRange(source, startSec, endSec)
  const left = source.getChannelData(0)
  const right = channels > 1 ? source.getChannelData(1) : null
  const totalFrames = Math.max(1, to - from)

  const encoder = new Mp3Encoder(channels, sr, kbps)
  const BLOCK = 1152
  const leftInt = new Int16Array(BLOCK)
  const rightInt = new Int16Array(BLOCK)
  const parts: Uint8Array[] = []
  let lastYield = performance.now()

  for (let i = from; i < to; i += BLOCK) {
    const count = Math.min(BLOCK, to - i)
    for (let j = 0; j < count; j += 1) {
      leftInt[j] = floatTo16(left[i + j])
      if (right) rightInt[j] = floatTo16(right[i + j])
    }
    const chunk = right
      ? encoder.encodeBuffer(leftInt.subarray(0, count), rightInt.subarray(0, count))
      : encoder.encodeBuffer(leftInt.subarray(0, count))
    if (chunk.length > 0) parts.push(new Uint8Array(chunk))
    if (performance.now() - lastYield > 40) {
      onProgress?.((i - from) / totalFrames)
      await new Promise((resolve) => window.setTimeout(resolve, 0))
      lastYield = performance.now()
    }
  }
  const tail = encoder.flush()
  if (tail.length > 0) parts.push(new Uint8Array(tail))
  onProgress?.(1)
  return new Blob(parts as BlobPart[], { type: 'audio/mpeg' })
}

// Normalized peak values (0..1) for the waveform drawing.
export function computePeaks(buffer: AudioBuffer, count: number): number[] {
  const data = buffer.getChannelData(0)
  const block = Math.max(1, Math.floor(data.length / count))
  const step = Math.max(1, Math.floor(block / 400))
  const peaks: number[] = []
  let max = 0
  for (let i = 0; i < count; i += 1) {
    const start = i * block
    const end = Math.min(data.length, start + block)
    let peak = 0
    for (let j = start; j < end; j += step) {
      const value = Math.abs(data[j])
      if (value > peak) peak = value
    }
    peaks.push(peak)
    if (peak > max) max = peak
  }
  return max > 0 ? peaks.map((peak) => peak / max) : peaks
}

export function createAudioContext(): AudioContext | null {
  const Ctor = getAudioContextCtor()
  return Ctor ? new Ctor() : null
}
