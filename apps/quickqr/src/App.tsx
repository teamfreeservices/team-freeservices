import { useEffect, useMemo, useRef, useState } from 'react'

import { encodeQr, QR_MAX_BYTES, qrToCanvas, qrToSvg, wifiPayload } from './lib/qr'

type ToolKey = 'qr' | 'password' | 'uuid'

const TOOLS: { key: ToolKey; label: string }[] = [
  { key: 'qr', label: 'QR' },
  { key: 'password', label: 'Password' },
  { key: 'uuid', label: 'UUID' },
]

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

const btn =
  'inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const btnPrimary =
  'inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-accent px-3.5 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40'

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      disabled={!text}
      className={btn}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        } catch {
          // Clipboard can be blocked; text stays selectable.
        }
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  )
}

const inputBox =
  'h-10 w-full rounded-lg border border-line bg-black/25 px-3 text-[13px] text-fg outline-none placeholder:text-faint focus:border-accent/50'

// ---- QR ----

// A bare domain such as `example.com` or `fs-quickqr.pages.dev` (with optional path).
function looksLikeBareDomain(text: string): boolean {
  const value = text.trim()
  if (!value || /\s/.test(value)) return false
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return false
  const hostPort = value.split(/[/?#]/, 1)[0]
  const host = hostPort.replace(/:\d+$/, '')
  if (!host || host.length > 253) return false
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return host.split('.').every((part) => Number(part) <= 255)
  if (host.toLowerCase() === 'localhost') return false
  const labels = host.split('.')
  if (labels.length < 2) return false
  if (!labels.every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return false
  return /^[a-z]{2,}$/i.test(labels[labels.length - 1])
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function QrTool() {
  const [mode, setMode] = useState<'text' | 'wifi'>('text')
  const [text, setText] = useState('')
  const [ssid, setSsid] = useState('')
  const [wifiPassword, setWifiPassword] = useState('')
  const [security, setSecurity] = useState<'WPA' | 'WEP' | 'nopass'>('WPA')
  const [hidden, setHidden] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [pngSize, setPngSize] = useState(1024)
  const [addHttps, setAddHttps] = useState(true)
  const previewRef = useRef<HTMLCanvasElement>(null)

  const bareDomain = mode === 'text' && looksLikeBareDomain(text)
  const linkText = bareDomain && addHttps ? `https://${text.trim()}` : text

  const payload = useMemo(() => {
    if (mode === 'text') return linkText
    if (!ssid.trim()) return ''
    return wifiPayload(ssid, wifiPassword, security, hidden)
  }, [mode, linkText, ssid, wifiPassword, security, hidden])

  const result = useMemo(() => {
    if (!payload.trim()) return { matrix: null as ReturnType<typeof encodeQr> | null, error: '' }
    try {
      return { matrix: encodeQr(payload), error: '' }
    } catch (error) {
      return { matrix: null, error: error instanceof Error ? error.message : 'Could not make the QR code.' }
    }
  }, [payload])

  useEffect(() => {
    const target = previewRef.current
    if (!target) return
    if (!result.matrix) {
      target.width = 0
      target.height = 0
      return
    }
    const rendered = qrToCanvas(result.matrix, 560, 4)
    target.width = rendered.width
    target.height = rendered.height
    const ctx = target.getContext('2d')
    if (ctx) ctx.drawImage(rendered, 0, 0)
  }, [result.matrix])

  const downloadPng = () => {
    if (!result.matrix) return
    const canvas = qrToCanvas(result.matrix, pngSize, 4)
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `quickqr-${mode}-${pngSize}.png`)
    }, 'image/png')
  }

  const downloadSvg = () => {
    if (!result.matrix) return
    const svg = qrToSvg(result.matrix, 4)
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `quickqr-${mode}.svg`)
  }

  const emptyPlaceholder = mode === 'text' ? 'Type text or a link to make a QR code.' : 'Enter the Wi-Fi name (SSID).'

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <section className="rounded-2xl border border-line bg-panel">
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMode('text')}
              className={cx(
                'h-8 rounded-lg px-3 text-[12px] font-medium transition-colors',
                mode === 'text' ? 'bg-white/[0.1] text-fg' : 'text-muted hover:text-fg',
              )}
            >
              Text / URL
            </button>
            <button
              type="button"
              onClick={() => setMode('wifi')}
              className={cx(
                'h-8 rounded-lg px-3 text-[12px] font-medium transition-colors',
                mode === 'wifi' ? 'bg-white/[0.1] text-fg' : 'text-muted hover:text-fg',
              )}
            >
              Wi-Fi
            </button>
          </div>
          <span className="hidden text-[11px] text-faint sm:inline">No expiry. No watermark.</span>
        </div>

        <div className="space-y-3 p-4">
          {mode === 'text' ? (
            <>
              <label className="block text-[11px] font-medium uppercase tracking-[0.12em] text-faint" htmlFor="qr-text">
                Text or link
              </label>
              <textarea
                id="qr-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                spellCheck={false}
                placeholder="https://example.com"
                className="h-36 w-full resize-none rounded-xl border border-line bg-black/25 p-3 font-mono text-[13px] leading-6 text-fg outline-none placeholder:text-faint focus:border-accent/50"
              />
              {bareDomain && (
                <div className="rounded-xl border border-accent/30 bg-accent/[0.06] p-3">
                  <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-fg">
                    <input
                      type="checkbox"
                      checked={addHttps}
                      onChange={(event) => setAddHttps(event.target.checked)}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                    <span>
                      Open as a link — add <code className="font-mono text-accent">https://</code> automatically
                    </span>
                  </label>
                  <p className="mt-1.5 pl-[26px] break-all text-[11px] leading-5 text-muted">
                    {addHttps ? (
                      <>
                        QR value: <code className="font-mono text-fg">{linkText}</code>
                      </>
                    ) : (
                      'QR value stays plain text. Phones show it as text, not a link.'
                    )}
                  </p>
                </div>
              )}
              <p className="text-[11px] leading-5 text-faint">
                Up to about {QR_MAX_BYTES} bytes. Korean text uses 3 bytes per character. The code never expires.
              </p>
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-faint" htmlFor="wifi-ssid">
                  Wi-Fi name (SSID)
                </label>
                <input
                  id="wifi-ssid"
                  value={ssid}
                  onChange={(event) => setSsid(event.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="MyHomeWiFi"
                  className={inputBox}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-faint" htmlFor="wifi-pass">
                  Password
                </label>
                <div className="flex gap-2">
                  <input
                    id="wifi-pass"
                    type={showPassword ? 'text' : 'password'}
                    value={wifiPassword}
                    onChange={(event) => setWifiPassword(event.target.value)}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={security === 'nopass'}
                    placeholder={security === 'nopass' ? 'Not needed for open networks' : 'Password'}
                    className={cx(inputBox, 'min-w-0 flex-1', security === 'nopass' && 'opacity-50')}
                  />
                  <button type="button" className={btn} onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[150px] flex-1">
                  <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-faint" htmlFor="wifi-sec">
                    Security
                  </label>
                  <select
                    id="wifi-sec"
                    value={security}
                    onChange={(event) => setSecurity(event.target.value as 'WPA' | 'WEP' | 'nopass')}
                    className={inputBox}
                  >
                    <option value="WPA">WPA / WPA2 / WPA3</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Open (no password)</option>
                  </select>
                </div>
                <label className="flex h-10 cursor-pointer items-center gap-2 text-[12px] text-muted">
                  <input
                    type="checkbox"
                    checked={hidden}
                    onChange={(event) => setHidden(event.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  Hidden network
                </label>
              </div>
              <p className="text-[11px] leading-5 text-faint">
                Point the phone camera at the code and join the network. Special characters in the name and password are
                escaped for you.
              </p>
            </div>
          )}

          {result.error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/[0.08] p-3 text-[12px] text-red-300">
              {result.error}
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col rounded-2xl border border-line bg-panel">
        <div className="flex min-h-11 items-center justify-between border-b border-line px-4 py-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Preview</span>
          {result.matrix && <span className="text-[11px] text-faint">Version {result.matrix.version}</span>}
        </div>
        <div className="flex flex-1 flex-col items-center gap-4 p-4">
          <div className="flex aspect-square w-full max-w-[260px] items-center justify-center overflow-hidden rounded-2xl bg-white p-3">
            {result.matrix ? (
              <canvas ref={previewRef} className="size-full [image-rendering:pixelated]" aria-label="QR code preview" />
            ) : (
              <p className="px-4 text-center text-[12px] text-black/50">{emptyPlaceholder}</p>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center justify-center gap-2">
            <select
              value={pngSize}
              onChange={(event) => setPngSize(Number(event.target.value))}
              aria-label="PNG size"
              className="h-9 rounded-lg border border-line bg-black/25 px-2.5 text-[12px] text-muted outline-none focus:border-accent/50"
            >
              <option value={512}>PNG 512px</option>
              <option value={1024}>PNG 1024px</option>
              <option value={2048}>PNG 2048px</option>
            </select>
            <button type="button" className={btnPrimary} disabled={!result.matrix} onClick={downloadPng}>
              Download PNG
            </button>
            <button type="button" className={btn} disabled={!result.matrix} onClick={downloadSvg}>
              Download SVG
            </button>
            <CopyButton text={result.matrix ? payload : ''} label="Copy text" />
          </div>
          <p className="text-center text-[11px] leading-5 text-faint">
            The code is made in your browser. Nothing is uploaded and nothing expires.
          </p>
        </div>
      </section>
    </div>
  )
}

// ---- Password ----

function randomInt(max: number): number {
  if (max <= 0) return 0
  const limit = Math.floor(0x100000000 / max) * max
  const buffer = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buffer)
    if (buffer[0] < limit) return buffer[0] % max
  }
}

const CHARSETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
} as const

function generatePassword(
  length: number,
  opts: { lower: boolean; upper: boolean; numbers: boolean; symbols: boolean; excludeSimilar: boolean },
): string {
  const similar = new Set('il1Lo0O|I')
  const sets: string[] = []
  if (opts.lower) sets.push(CHARSETS.lower)
  if (opts.upper) sets.push(CHARSETS.upper)
  if (opts.numbers) sets.push(CHARSETS.numbers)
  if (opts.symbols) sets.push(CHARSETS.symbols)
  const cleaned = sets
    .map((set) => (opts.excludeSimilar ? [...set].filter((char) => !similar.has(char)).join('') : set))
    .filter((set) => set.length > 0)
  if (cleaned.length === 0) return ''
  const pool = cleaned.join('')
  const chars: string[] = cleaned.map((set) => set[randomInt(set.length)])
  while (chars.length < length) chars.push(pool[randomInt(pool.length)])
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.slice(0, length).join('')
}

function strengthFor(password: string, poolSize: number): { label: string; percent: number; color: string } {
  if (!password) return { label: '—', percent: 0, color: 'bg-white/10' }
  const bits = password.length * Math.log2(Math.max(2, poolSize))
  const percent = Math.min(100, Math.round((bits / 128) * 100))
  if (bits < 40) return { label: 'Weak', percent, color: 'bg-red-400' }
  if (bits < 60) return { label: 'Fair', percent, color: 'bg-amber-400' }
  if (bits < 80) return { label: 'Good', percent, color: 'bg-accent' }
  return { label: 'Strong', percent, color: 'bg-emerald-400' }
}

function PasswordTool() {
  const [length, setLength] = useState(16)
  const [lower, setLower] = useState(true)
  const [upper, setUpper] = useState(true)
  const [numbers, setNumbers] = useState(true)
  const [symbols, setSymbols] = useState(true)
  const [excludeSimilar, setExcludeSimilar] = useState(false)
  const [nonce, setNonce] = useState(0)

  const options = { lower, upper, numbers, symbols, excludeSimilar }
  const password = useMemo(() => generatePassword(length, options), [length, lower, upper, numbers, symbols, excludeSimilar, nonce])

  const poolSize = useMemo(() => {
    const similar = new Set('il1Lo0O|I')
    const count = (set: string) =>
      excludeSimilar ? [...set].filter((char) => !similar.has(char)).length : set.length
    return (
      (lower ? count(CHARSETS.lower) : 0) +
      (upper ? count(CHARSETS.upper) : 0) +
      (numbers ? count(CHARSETS.numbers) : 0) +
      (symbols ? count(CHARSETS.symbols) : 0)
    )
  }, [lower, upper, numbers, symbols, excludeSimilar])

  const strength = strengthFor(password, poolSize)

  const toggles: { label: string; value: boolean; set: (value: boolean) => void }[] = [
    { label: 'Uppercase A-Z', value: upper, set: setUpper },
    { label: 'Lowercase a-z', value: lower, set: setLower },
    { label: 'Numbers 0-9', value: numbers, set: setNumbers },
    { label: 'Symbols !@#', value: symbols, set: setSymbols },
    { label: 'Exclude similar (i l 1 L o 0 O)', value: excludeSimilar, set: setExcludeSimilar },
  ]

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <section className="rounded-2xl border border-line bg-panel">
        <div className="flex min-h-11 items-center justify-between border-b border-line px-4 py-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Password</span>
          <button type="button" className={btn} onClick={() => setNonce((value) => value + 1)}>
            Generate new
          </button>
        </div>
        <div className="space-y-4 p-4">
          <div className="flex items-center gap-2 rounded-xl border border-line bg-black/25 p-3">
            <code className="min-w-0 flex-1 break-all font-mono text-[16px] leading-7 text-fg">
              {password || <span className="text-[13px] text-faint">Pick at least one character set.</span>}
            </code>
            <CopyButton text={password} />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-faint">
              <span>Strength: <span className="text-muted">{strength.label}</span></span>
              <span>~{password ? Math.round(password.length * Math.log2(Math.max(2, poolSize))) : 0} bits</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div className={cx('h-full rounded-full transition-all', strength.color)} style={{ width: `${strength.percent}%` }} />
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-[12px] text-muted" htmlFor="pw-length">
              <span>Length</span>
              <span className="font-mono text-fg">{length}</span>
            </label>
            <input
              id="pw-length"
              type="range"
              min={8}
              max={64}
              value={length}
              onChange={(event) => setLength(Number(event.target.value))}
              className="w-full accent-[var(--color-accent)]"
            />
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {toggles.map((item) => (
              <label
                key={item.label}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-fg"
              >
                <input
                  type="checkbox"
                  checked={item.value}
                  onChange={(event) => item.set(event.target.checked)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                {item.label}
              </label>
            ))}
          </div>
          <p className="text-[11px] leading-5 text-faint">
            Made with your browser's secure random number generator. Nothing is saved or sent anywhere.
          </p>
        </div>
      </section>
    </div>
  )
}

// ---- UUID ----

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function UuidTool() {
  const [count, setCount] = useState(5)
  const [nonce, setNonce] = useState(0)
  const uuids = useMemo(() => Array.from({ length: count }, () => makeUuid()), [count, nonce])
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <section className="rounded-2xl border border-line bg-panel">
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">UUID v4</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
              aria-label="How many UUIDs"
              className="h-9 rounded-lg border border-line bg-black/25 px-2.5 text-[12px] text-muted outline-none focus:border-accent/50"
            >
              {[1, 5, 10, 20].map((value) => (
                <option key={value} value={value}>
                  {value} UUID{value === 1 ? '' : 's'}
                </option>
              ))}
            </select>
            <button type="button" className={btn} onClick={() => setNonce((value) => value + 1)}>
              Generate new
            </button>
            <CopyButton text={uuids.join('\n')} label="Copy all" />
          </div>
        </div>
        <div className="p-4">
          <ul className="space-y-2">
            {uuids.map((uuid, index) => (
              <li
                key={`${nonce}-${index}`}
                className="flex items-center gap-2 rounded-xl border border-line bg-black/25 py-2 pl-3 pr-2"
              >
                <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-fg">{uuid}</code>
                <button
                  type="button"
                  className={btn}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(uuid)
                      setCopiedIndex(index)
                      window.setTimeout(() => setCopiedIndex((current) => (current === index ? null : current)), 1200)
                    } catch {
                      // Clipboard can be blocked; the UUID stays selectable.
                    }
                  }}
                >
                  {copiedIndex === index ? 'Copied' : 'Copy'}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-5 text-faint">
            Version 4 random UUIDs from your browser's secure random generator. Nothing is sent to a server.
          </p>
        </div>
      </section>
    </div>
  )
}

export default function App() {
  const [tool, setTool] = useState<ToolKey>('qr')

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent text-[13px] font-bold text-bg">Q</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">QuickQR</span>
        </div>
        <nav className="flex items-center gap-1 overflow-x-auto">
          {TOOLS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTool(item.key)}
              aria-pressed={tool === item.key}
              className={cx(
                'h-8 shrink-0 rounded-lg px-3 text-[12px] font-medium transition-colors',
                tool === item.key ? 'bg-fg text-bg' : 'text-muted hover:bg-white/[0.06] hover:text-fg',
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 py-4 sm:px-6">
        <p className="mb-3 shrink-0 text-[12px] text-muted">
          Free forever. No ads, no sign-up, no expiry. Everything runs in your browser.
        </p>
        <div className="flex min-h-0 flex-1 flex-col">
          {tool === 'qr' && <QrTool />}
          {tool === 'password' && <PasswordTool />}
          {tool === 'uuid' && <UuidTool />}
        </div>
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
