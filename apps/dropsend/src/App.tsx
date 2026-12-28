import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'

type Mode = 'send' | 'receive'

type SentCode = { code: string; expiresIn: number }
type FileSent = { code: string; name: string; size: number; expiresIn: number }
type Received = { type: 'text'; text: string } | { type: 'file'; name: string; mime: string; size: number; code: string }

const MAX_FILE = 10 * 1024 * 1024

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        } catch {
          // Clipboard can be blocked; the text stays selectable.
        }
      }}
      className="inline-flex h-8 shrink-0 items-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40"
    >
      {copied ? 'Copied' : label}
    </button>
  )
}

function CodeCard({ code, note }: { code: string; note: string }) {
  return (
    <div className="mt-4 rounded-xl border border-accent/25 bg-accent/[0.07] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-[0.12em] text-faint">Your code</div>
          <div className="mt-1 select-all font-mono text-[32px] font-semibold leading-none tracking-[0.18em] text-fg">
            {code}
          </div>
        </div>
        <CopyButton text={code} label="Copy code" />
      </div>
      <p className="mt-3 text-[12px] leading-5 text-muted">{note}</p>
    </div>
  )
}

export default function App() {
  const [mode, setMode] = useState<Mode>('send')

  // Send text
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<SentCode | null>(null)
  const [textError, setTextError] = useState('')

  // Send file
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [fileSent, setFileSent] = useState<FileSent | null>(null)
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Receive
  const [code, setCode] = useState('')
  const [opening, setOpening] = useState(false)
  const [received, setReceived] = useState<Received | null>(null)
  const [recvError, setRecvError] = useState('')

  const sendText = async () => {
    setTextError('')
    if (!text.trim()) {
      setTextError('Enter text, a link or a code snippet.')
      return
    }
    setSending(true)
    try {
      const res = await fetch('https://fs-dropsend-api.teamfreeservices.workers.dev/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const data = (await res.json()) as { code?: string; expiresIn?: number; error?: string }
      if (!res.ok || !data.code) throw new Error(data.error || 'Send failed. Try again.')
      setSent({ code: data.code, expiresIn: data.expiresIn ?? 600 })
      setText('')
    } catch (error) {
      setTextError(error instanceof Error ? error.message : 'Send failed. Try again.')
    } finally {
      setSending(false)
    }
  }

  const pickFile = (next: File | null) => {
    setFileError('')
    if (!next) return
    if (next.size === 0) {
      setFileError('That file is empty.')
      return
    }
    if (next.size > MAX_FILE) {
      setFileError('File is too large. Max 10 MB.')
      return
    }
    setFile(next)
  }

  const uploadFile = async () => {
    setFileError('')
    if (!file) {
      setFileError('Choose a file first.')
      return
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file, file.name)
      const res = await fetch('https://fs-dropsend-api.teamfreeservices.workers.dev/api/file', { method: 'POST', body: form })
      const data = (await res.json()) as { code?: string; name?: string; size?: number; expiresIn?: number; error?: string }
      if (!res.ok || !data.code) throw new Error(data.error || 'Upload failed. Try again.')
      setFileSent({ code: data.code, name: data.name ?? file.name, size: data.size ?? file.size, expiresIn: data.expiresIn ?? 86400 })
      setFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'Upload failed. Try again.')
    } finally {
      setUploading(false)
    }
  }

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    pickFile(event.target.files?.[0] ?? null)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    pickFile(event.dataTransfer.files?.[0] ?? null)
  }

  const openCode = async () => {
    setRecvError('')
    setReceived(null)
    if (!/^\d{6}$/.test(code)) {
      setRecvError('Enter the 6-digit code.')
      return
    }
    setOpening(true)
    try {
      const res = await fetch(`https://fs-dropsend-api.teamfreeservices.workers.dev/api/get/${code}`)
      const data = (await res.json()) as
        | { type: 'text'; text: string }
        | { type: 'file'; name: string; mime: string; size: number }
        | { error?: string }
      if (!res.ok) throw new Error(('error' in data && data.error) || 'Code not found or expired.')
      if ('type' in data && data.type === 'text') setReceived({ type: 'text', text: data.text })
      else if ('type' in data && data.type === 'file') {
        setReceived({ type: 'file', name: data.name, mime: data.mime, size: data.size, code })
      }
    } catch (error) {
      setRecvError(error instanceof Error ? error.message : 'Could not open the code.')
    } finally {
      setOpening(false)
    }
  }

  const card = 'rounded-2xl border border-line bg-panel p-5'
  const label = 'text-[12px] font-medium uppercase tracking-[0.1em] text-faint'
  const primary =
    'inline-flex h-10 items-center justify-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50'
  const secondary =
    'inline-flex h-10 items-center justify-center rounded-xl border border-line px-4 text-[13px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="shrink-0 border-b border-line">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-7 place-items-center rounded-lg bg-accent text-[13px] font-bold text-bg">D</span>
            <span className="text-[15px] font-semibold tracking-[-0.02em]">DropSend</span>
          </div>
          <span className="text-[11px] text-faint">No login · Auto delete</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6">
        <div className="mb-6 flex items-center gap-1 self-center rounded-xl border border-line bg-panel p-1">
          {(['send', 'receive'] as Mode[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setMode(item)}
              aria-pressed={mode === item}
              className={cx(
                'h-9 rounded-lg px-5 text-[13px] font-semibold transition-colors',
                mode === item ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
              )}
            >
              {item === 'send' ? 'Send' : 'Receive'}
            </button>
          ))}
        </div>

        {mode === 'send' && (
          <div className="flex flex-col gap-4">
            <section className={card}>
              <label htmlFor="drop-text" className={label}>
                Text, link or code snippet
              </label>
              <textarea
                id="drop-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Paste or type anything here…"
                spellCheck={false}
                className="mt-3 h-36 w-full resize-none rounded-xl border border-line bg-black/25 p-3 text-[13px] leading-6 text-fg outline-none placeholder:text-faint focus:border-accent/50"
              />
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-[11px] text-faint">{text.length.toLocaleString()} / 20,000</span>
                <button type="button" onClick={sendText} disabled={sending || !text.trim()} className={primary}>
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </div>
              {textError && <p className="mt-2 text-[12px] text-red-300">{textError}</p>}
              {sent && <CodeCard code={sent.code} note="Share this code. Expires in 10 minutes." />}
            </section>

            <section className={card}>
              <div className={label}>File (max 10 MB)</div>
              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cx(
                  'mt-3 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center transition-colors',
                  dragging ? 'border-accent/70 bg-accent/[0.08]' : 'border-line-strong bg-black/15',
                )}
              >
                <p className="text-[13px] text-muted">
                  {file ? (
                    <>
                      <span className="break-all text-fg">{file.name}</span> · {formatSize(file.size)}
                    </>
                  ) : (
                    'Drop a file here, or pick one'
                  )}
                </p>
                <input ref={fileInputRef} type="file" onChange={onFileChange} className="hidden" />
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  <button type="button" onClick={() => fileInputRef.current?.click()} className={secondary}>
                    {file ? 'Choose another' : 'Choose file'}
                  </button>
                  {file && (
                    <button type="button" onClick={uploadFile} disabled={uploading} className={primary}>
                      {uploading ? 'Uploading…' : 'Upload'}
                    </button>
                  )}
                </div>
              </div>
              {fileError && <p className="mt-2 text-[12px] text-red-300">{fileError}</p>}
              {fileSent && (
                <CodeCard
                  code={fileSent.code}
                  note={`${fileSent.name} · ${formatSize(fileSent.size)}. Expires in 24 hours.`}
                />
              )}
            </section>
          </div>
        )}

        {mode === 'receive' && (
          <div className="flex flex-col gap-4">
            <section className={card}>
              <label htmlFor="drop-code" className={label}>
                Enter the 6-digit code
              </label>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                <input
                  id="drop-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void openCode()
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-black/25 px-3 text-center font-mono text-[18px] tracking-[0.25em] text-fg outline-none placeholder:text-faint focus:border-accent/50"
                />
                <button type="button" onClick={openCode} disabled={opening || code.length !== 6} className={primary}>
                  {opening ? 'Opening…' : 'Open'}
                </button>
              </div>
              {recvError && <p className="mt-2 text-[12px] text-red-300">{recvError}</p>}
            </section>

            {received?.type === 'text' && (
              <section className={card}>
                <div className="flex items-center justify-between gap-2">
                  <span className={label}>Received text</span>
                  <CopyButton text={received.text} />
                </div>
                <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-black/25 p-3 font-mono text-[13px] leading-6 text-fg">
                  {received.text}
                </pre>
              </section>
            )}

            {received?.type === 'file' && (
              <section className={card}>
                <span className={label}>Received file</span>
                <div className="mt-3 flex flex-col gap-3 rounded-xl border border-line bg-black/25 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="break-all text-[14px] font-medium text-fg">{received.name}</div>
                    <div className="mt-0.5 text-[12px] text-faint">
                      {formatSize(received.size)} · {received.mime}
                    </div>
                  </div>
                  <a href={`https://fs-dropsend-api.teamfreeservices.workers.dev/api/file/${received.code}`} download className={cx(primary, 'shrink-0')}>
                    Download
                  </a>
                </div>
                <p className="mt-2 text-[11px] text-faint">The link works until the 24 hour expiry.</p>
              </section>
            )}
          </div>
        )}
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
