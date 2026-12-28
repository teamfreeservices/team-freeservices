import { useMemo, useRef, useState, type ReactNode } from 'react'

type ToolKey = 'json' | 'base64' | 'jwt' | 'regex'

const TOOLS: { key: ToolKey; label: string }[] = [
  { key: 'json', label: 'JSON' },
  { key: 'base64', label: 'Base64' },
  { key: 'jwt', label: 'JWT' },
  { key: 'regex', label: 'Regex' },
]

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

const btn =
  'inline-flex h-8 shrink-0 items-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const btnPrimary =
  'inline-flex h-8 shrink-0 items-center rounded-lg bg-accent px-3 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40'

function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-h-0 flex-col rounded-2xl border border-line bg-panel">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3.5">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{title}</span>
        <div className="flex items-center gap-1.5">{actions}</div>
      </div>
      <div className="min-h-0 flex-1 p-3">{children}</div>
    </section>
  )
}

function CopyButton({ text }: { text: string }) {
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
          // Clipboard can be blocked; the text stays selectable.
        }
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

const inputClass =
  'min-h-0 w-full flex-1 resize-none rounded-xl border border-line bg-black/25 p-3 text-[13px] leading-6 text-fg outline-none placeholder:text-faint focus:border-accent/50'
const outputClass =
  'min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-black/25 p-3 font-mono text-[13px] leading-6 text-fg'

function OutputBox({ text, error, empty }: { text: string; error?: string; empty: string }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {error ? (
        <div className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-red-500/30 bg-red-500/[0.08] p-3 font-mono text-[13px] leading-6 text-red-300">
          {error}
        </div>
      ) : text ? (
        <pre className={outputClass}>{text}</pre>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center rounded-xl border border-dashed border-line p-3 text-center text-[12px] text-faint">
          {empty}
        </div>
      )}
    </div>
  )
}

// ---- JSON ----

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep)
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
    return Object.fromEntries(entries.map(([key, item]) => [key, sortDeep(item)]))
  }
  return value
}

function JsonTool() {
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [error, setError] = useState('')

  const run = (mode: 'format' | 'minify' | 'sort') => {
    setError('')
    if (!input.trim()) {
      setOutput('')
      setError('Paste JSON first.')
      return
    }
    try {
      const parsed: unknown = JSON.parse(input)
      const value = mode === 'sort' ? sortDeep(parsed) : parsed
      setOutput(mode === 'minify' ? JSON.stringify(value) : JSON.stringify(value, null, 2))
    } catch (err) {
      setOutput('')
      const raw = err instanceof Error ? err.message : 'Invalid JSON.'
      const pos = /position (\d+)/i.exec(raw)
      let where = ''
      if (pos) {
        const index = Number(pos[1])
        const before = input.slice(0, index)
        const line = before.split('\n').length
        const column = index - before.lastIndexOf('\n')
        where = ` (line ${line}, column ${column})`
      }
      setError(`Invalid JSON${where}: ${raw}`)
    }
  }

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
      <Panel
        title="Input"
        actions={
          <button type="button" className={btn} onClick={() => { setInput(''); setOutput(''); setError('') }}>
            Clear
          </button>
        }
      >
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          spellCheck={false}
          placeholder='{"name":"OneDeck","tools":4,"ok":true}'
          className={inputClass}
        />
      </Panel>
      <Panel
        title="Output"
        actions={
          <>
            <button type="button" className={btn} onClick={() => run('minify')}>
              Minify
            </button>
            <button type="button" className={btn} onClick={() => run('sort')}>
              Sort keys
            </button>
            <button type="button" className={btnPrimary} onClick={() => run('format')}>
              Format
            </button>
            <CopyButton text={output} />
          </>
        }
      >
        <div className="flex h-full min-h-0 flex-col">
          <OutputBox text={output} error={error} empty="Paste JSON on the left, then press Format." />
        </div>
      </Panel>
    </div>
  )
}

// ---- Base64 ----

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function Base64Tool() {
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [error, setError] = useState('')

  const encode = () => {
    setError('')
    if (!input) {
      setOutput('')
      return
    }
    try {
      setOutput(bytesToBase64(new TextEncoder().encode(input)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encode failed.')
    }
  }

  const decode = () => {
    setError('')
    if (!input) {
      setOutput('')
      return
    }
    try {
      const clean = input.replace(/\s+/g, '')
      const binary = atob(clean)
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
      setOutput(new TextDecoder().decode(bytes))
    } catch {
      setOutput('')
      setError('Not valid Base64. Check for extra characters.')
    }
  }

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
      <Panel
        title="Input"
        actions={
          <button type="button" className={btn} onClick={() => { setInput(''); setOutput(''); setError('') }}>
            Clear
          </button>
        }
      >
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          spellCheck={false}
          placeholder="Text or Base64"
          className={inputClass}
        />
      </Panel>
      <Panel
        title="Output"
        actions={
          <>
            <button type="button" className={btn} onClick={decode}>
              Decode
            </button>
            <button type="button" className={btnPrimary} onClick={encode}>
              Encode
            </button>
            <CopyButton text={output} />
          </>
        }
      >
        <div className="flex h-full min-h-0 flex-col">
          <OutputBox text={output} error={error} empty="Encode or decode UTF-8 text. Korean works." />
        </div>
      </Panel>
    </div>
  )
}

// ---- JWT ----

function decodeBase64Url(part: string): string {
  const normalized = part.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function JwtTool() {
  const [input, setInput] = useState('')

  const result = useMemo(() => {
    const token = input.trim()
    if (!token) return { text: '', error: '', note: '', empty: true }
    const parts = token.split('.')
    if (parts.length < 2 || parts.length > 3) {
      return { text: '', error: 'A JWT has 2 or 3 dot-separated parts.', note: '', empty: false }
    }
    try {
      const header: unknown = JSON.parse(decodeBase64Url(parts[0]))
      const payload: unknown = JSON.parse(decodeBase64Url(parts[1]))
      const notes: string[] = []
      let expLabel = ''
      if (payload && typeof payload === 'object' && 'exp' in payload) {
        const exp = (payload as { exp?: unknown }).exp
        if (typeof exp === 'number' && Number.isFinite(exp)) {
          const date = new Date(exp * 1000)
          const expired = date.getTime() < Date.now()
          expLabel = `exp: ${date.toLocaleString('ko-KR')} (${expired ? 'expired' : 'valid'})`
        }
      }
      notes.push(parts.length === 3 ? 'Signature is not verified. This only decodes the text.' : 'No signature part found.')
      const text =
        `// Header\n${JSON.stringify(header, null, 2)}\n\n// Payload\n${JSON.stringify(payload, null, 2)}` +
        (expLabel ? `\n\n// ${expLabel}` : '')
      return { text, error: '', note: notes.join(' '), empty: false }
    } catch {
      return { text: '', error: 'Could not decode this token. Check that all parts are valid Base64URL JSON.', note: '', empty: false }
    }
  }, [input])

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
      <Panel
        title="Token"
        actions={
          <button type="button" className={btn} onClick={() => setInput('')}>
            Clear
          </button>
        }
      >
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          spellCheck={false}
          placeholder="eyJhbGciOi..."
          className={inputClass}
        />
      </Panel>
      <Panel
        title="Decoded"
        actions={
          <>
            {result.note && <span className="hidden text-[11px] text-faint sm:inline">{result.note}</span>}
            <CopyButton text={result.text} />
          </>
        }
      >
        <div className="flex h-full min-h-0 flex-col">
          <OutputBox
            text={result.text}
            error={result.error}
            empty={result.empty ? 'Paste a JWT. Header and payload decode as you type.' : ''}
          />
        </div>
      </Panel>
    </div>
  )
}

// ---- Regex ----

type RegexMatch = { index: number; text: string; groups: (string | undefined)[] }
type Segment = { text: string; mark: boolean }

function RegexTool() {
  const [pattern, setPattern] = useState('')
  const [flags, setFlags] = useState('g')
  const [input, setInput] = useState('')
  const testRef = useRef<HTMLTextAreaElement>(null)

  const result = useMemo(() => {
    if (!pattern) return { error: '', segments: [] as Segment[], matches: [] as RegexMatch[], empty: true }
    let regex: RegExp
    try {
      const safeFlags = flags.includes('g') ? flags : `${flags}g`
      regex = new RegExp(pattern, safeFlags)
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Invalid pattern.',
        segments: [] as Segment[],
        matches: [] as RegexMatch[],
        empty: false,
      }
    }
    const matches: RegexMatch[] = []
    const segments: Segment[] = []
    let cursor = 0
    const maxMatches = 300
    let match: RegExpExecArray | null
    while ((match = regex.exec(input)) !== null && matches.length < maxMatches) {
      const start = match.index
      const text = match[0]
      if (start > cursor) segments.push({ text: input.slice(cursor, start), mark: false })
      if (text) segments.push({ text, mark: true })
      matches.push({ index: start, text, groups: match.slice(1) })
      cursor = start + text.length
      if (match[0] === '') regex.lastIndex += 1
      if (regex.lastIndex > input.length) break
    }
    if (cursor < input.length) segments.push({ text: input.slice(cursor), mark: false })
    return { error: '', segments, matches, empty: false }
  }, [pattern, flags, input])

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
      <Panel title="Pattern">
        <div className="flex h-full min-h-0 flex-col gap-2">
          {/* Pattern row stays one line (36px) tall. Enter jumps to Test text. */}
          <div className="flex h-9 shrink-0 items-center gap-2">
            <span className="grid h-9 shrink-0 place-items-center rounded-lg border border-line bg-black/25 px-2.5 font-mono text-[13px] text-faint">
              /
            </span>
            <input
              value={pattern}
              onChange={(event) => setPattern(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  testRef.current?.focus()
                }
              }}
              type="text"
              spellCheck={false}
              placeholder="\\b\\w+@\\w+\\.\\w+\\b"
              className="h-9 min-w-0 flex-1 self-center rounded-lg border border-line bg-black/25 px-3 font-mono text-[13px] leading-9 outline-none placeholder:text-faint focus:border-accent/50"
            />
            <span className="grid h-9 shrink-0 place-items-center rounded-lg border border-line bg-black/25 px-2.5 font-mono text-[13px] text-faint">
              /
            </span>
            <input
              value={flags}
              onChange={(event) => setFlags(event.target.value.replace(/[^dgimsuvy]/g, ''))}
              type="text"
              spellCheck={false}
              placeholder="g"
              title="Flags: g, i, m, s, u, y"
              className="h-9 w-16 shrink-0 self-center rounded-lg border border-line bg-black/25 px-3 font-mono text-[13px] leading-9 outline-none placeholder:text-faint focus:border-accent/50"
            />
          </div>
          <textarea
            ref={testRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            spellCheck={false}
            placeholder="Test text"
            className={`${inputClass} min-h-[120px]`}
          />
        </div>
      </Panel>
      <Panel title="Matches">
        <div className="flex h-full min-h-0 flex-col gap-2">
          {result.error ? (
            <div className="rounded-xl border border-red-500/30 bg-red-500/[0.08] p-3 font-mono text-[13px] text-red-300">
              {result.error}
            </div>
          ) : result.empty ? (
            <div className="grid min-h-[80px] flex-1 place-items-center rounded-xl border border-dashed border-line p-3 text-center text-[12px] text-faint">
              Enter a pattern and test text.
            </div>
          ) : (
            <>
              <div className="max-h-40 shrink-0 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-black/25 p-3 font-mono text-[13px] leading-6">
                {input ? (
                  result.segments.map((segment, index) =>
                    segment.mark ? <mark key={index}>{segment.text}</mark> : <span key={index}>{segment.text}</span>,
                  )
                ) : (
                  <span className="text-faint">Test text is empty.</span>
                )}
              </div>
              <div className="flex shrink-0 items-center justify-between text-[11px] text-faint">
                <span>
                  {result.matches.length} match{result.matches.length === 1 ? '' : 'es'}
                  {result.matches.length >= 300 ? ' (first 300)' : ''}
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-black/25">
                {result.matches.length === 0 ? (
                  <p className="p-3 text-[12px] text-faint">No matches.</p>
                ) : (
                  <ul className="divide-y divide-line font-mono text-[12px]">
                    {result.matches.map((item, index) => (
                      <li key={index} className="flex gap-3 px-3 py-1.5">
                        <span className="w-10 shrink-0 text-faint">@{item.index}</span>
                        <span className="min-w-0 break-all text-fg">
                          {item.text || <span className="text-faint">(empty match)</span>}
                          {item.groups.length > 0 && (
                            <span className="ml-2 text-muted">
                              {item.groups.map((group, groupIndex) => (
                                <span key={groupIndex} className="mr-2">
                                  ${groupIndex + 1}={group ?? '—'}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </Panel>
    </div>
  )
}

export default function App() {
  const [tool, setTool] = useState<ToolKey>('json')

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent font-mono text-[13px] font-bold text-bg">
            {'{}'}
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">JsonLens</span>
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
                tool === item.key
                  ? 'bg-fg text-bg'
                  : 'text-muted hover:bg-white/[0.06] hover:text-fg',
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex min-h-0 flex-1 flex-col px-4 py-4 sm:px-6">
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] text-muted">
            Everything runs in your browser. Nothing is sent to a server.
          </p>
          <p className="hidden text-[11px] text-faint sm:block">
            {tool === 'json' && 'Format, minify or sort keys of JSON.'}
            {tool === 'base64' && 'Encode or decode UTF-8 text as Base64.'}
            {tool === 'jwt' && 'Read JWT header and payload. No signature check.'}
            {tool === 'regex' && 'Test a pattern live and inspect matches.'}
          </p>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {tool === 'json' && <JsonTool />}
          {tool === 'base64' && <Base64Tool />}
          {tool === 'jwt' && <JwtTool />}
          {tool === 'regex' && <RegexTool />}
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
