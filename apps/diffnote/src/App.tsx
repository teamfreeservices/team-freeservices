import { Fragment, useDeferredValue, useMemo, useState, type ReactNode } from 'react'

import { buildDiff, dedupeLines, textStats, type DiffRow, type Segment, type TextStats } from './lib/diff'

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

const btn =
  'inline-flex h-8 shrink-0 items-center rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const btnActive =
  'inline-flex h-8 shrink-0 items-center rounded-lg bg-fg px-3 text-[12px] font-semibold text-bg transition-opacity hover:opacity-90'

function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-panel">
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

const textareaClass =
  'h-52 w-full resize-y rounded-xl border border-line bg-black/25 p-3 text-[13px] leading-6 text-fg outline-none placeholder:text-faint focus:border-accent/50 lg:h-56'

type ViewMode = 'inline' | 'side'
type Target = 'original' | 'changed' | 'both'

const TARGETS: { key: Target; label: string }[] = [
  { key: 'original', label: 'Original' },
  { key: 'changed', label: 'Changed' },
  { key: 'both', label: 'Both' },
]

function diffSegments(parts: Segment[], tone: 'red' | 'green') {
  const hasText = parts.some((part) => part.text.length > 0)
  if (!hasText) return '\u00A0'
  return parts.map((part, index) => {
    if (part.kind === 'eq') {
      return (
        <span key={index} className={tone === 'red' ? 'text-red-200/90' : 'text-emerald-200/90'}>
          {part.text}
        </span>
      )
    }
    const markClass =
      tone === 'red'
        ? 'rounded-[2px] bg-red-500/35 text-red-50'
        : 'rounded-[2px] bg-emerald-500/35 text-emerald-50'
    return (
      <span key={index} className={markClass}>
        {part.text}
      </span>
    )
  })
}

function DiffView({ rows, view }: { rows: DiffRow[]; view: ViewMode }) {
  const MAX_ROWS = 4000
  const shown = rows.slice(0, MAX_ROWS)
  const cut = rows.length > MAX_ROWS

  if (view === 'side') {
    return (
      <div className="overflow-auto">
        <div className="min-w-[640px]">
          <div className="sticky top-0 z-10 grid grid-cols-2 border-b border-line bg-panel text-[10px] font-medium uppercase tracking-[0.12em] text-faint">
            <span className="px-3 py-1.5">Original</span>
            <span className="border-l border-line px-3 py-1.5">Changed</span>
          </div>
          <div className="font-mono text-[12px] leading-6">
            {shown.map((row, index) => {
              if (row.kind === 'equal') {
                return (
                  <div key={index} className="grid grid-cols-2 border-b border-line/50 last:border-0">
                    <div className="grid grid-cols-[2.75rem_1fr]">
                      <span className="select-none px-2 text-right text-[11px] leading-6 text-faint">{row.aLine}</span>
                      <span className="whitespace-pre-wrap break-words px-2 text-muted">{row.text || '\u00A0'}</span>
                    </div>
                    <div className="grid grid-cols-[2.75rem_1fr] border-l border-line/50">
                      <span className="select-none px-2 text-right text-[11px] leading-6 text-faint">{row.bLine}</span>
                      <span className="whitespace-pre-wrap break-words px-2 text-muted">{row.text || '\u00A0'}</span>
                    </div>
                  </div>
                )
              }
              return (
                <div key={index} className="grid grid-cols-2 border-b border-line/50 last:border-0">
                  <div className={cx('grid grid-cols-[2.75rem_1fr]', row.delParts ? 'bg-red-500/[0.10]' : 'bg-white/[0.015]')}>
                    <span className="select-none px-2 text-right text-[11px] leading-6 text-faint">{row.aLine ?? ''}</span>
                    <span className="min-h-6 px-2 break-words">
                      {row.delParts ? diffSegments(row.delParts, 'red') : '\u00A0'}
                    </span>
                  </div>
                  <div
                    className={cx(
                      'grid grid-cols-[2.75rem_1fr] border-l border-line/50',
                      row.addParts ? 'bg-emerald-500/[0.10]' : 'bg-white/[0.015]',
                    )}
                  >
                    <span className="select-none px-2 text-right text-[11px] leading-6 text-faint">{row.bLine ?? ''}</span>
                    <span className="min-h-6 px-2 break-words">
                      {row.addParts ? diffSegments(row.addParts, 'green') : '\u00A0'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        {cut && (
          <p className="border-t border-line px-3 py-2 text-[11px] text-faint">
            Showing the first {MAX_ROWS.toLocaleString()} rows.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="overflow-auto">
      <div className="font-mono text-[12px] leading-6">
        {shown.map((row, index) => {
          if (row.kind === 'equal') {
            return (
              <div key={index} className="grid grid-cols-[2.75rem_2.75rem_1fr] border-b border-line/50 last:border-0">
                <span className="select-none px-2 text-right text-[11px] leading-6 text-faint">{row.aLine}</span>
                <span className="select-none px-2 text-right text-[11px] leading-6 text-faint">{row.bLine}</span>
                <span className="whitespace-pre-wrap break-words px-2 text-muted">{row.text || '\u00A0'}</span>
              </div>
            )
          }
          return (
            <Fragment key={index}>
              {row.delParts && (
                <div className="grid grid-cols-[2.75rem_2.75rem_1fr] border-b border-line/50 bg-red-500/[0.10]">
                  <span className="select-none px-2 text-right text-[11px] leading-6 text-red-300/80">{row.aLine ?? ''}</span>
                  <span className="select-none px-2 text-right text-[11px] leading-6 text-red-300/80">{'\u00A0'}</span>
                  <span className="min-h-6 px-2 break-words">{diffSegments(row.delParts, 'red')}</span>
                </div>
              )}
              {row.addParts && (
                <div className="grid grid-cols-[2.75rem_2.75rem_1fr] border-b border-line/50 bg-emerald-500/[0.10]">
                  <span className="select-none px-2 text-right text-[11px] leading-6 text-emerald-300/80">{'\u00A0'}</span>
                  <span className="select-none px-2 text-right text-[11px] leading-6 text-emerald-300/80">{row.bLine ?? ''}</span>
                  <span className="min-h-6 px-2 break-words">{diffSegments(row.addParts, 'green')}</span>
                </div>
              )}
            </Fragment>
          )
        })}
      </div>
      {cut && (
        <p className="border-t border-line px-3 py-2 text-[11px] text-faint">
          Showing the first {MAX_ROWS.toLocaleString()} rows.
        </p>
      )}
    </div>
  )
}

function SideStats({ label, stats }: { label: string; stats: TextStats }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{label}</p>
      <p className="mt-1 text-[12px] leading-5 text-muted">
        <span className="text-fg">{stats.charsWithSpaces.toLocaleString()}</span> chars
        <span className="text-faint"> (</span>
        <span className="text-fg">{stats.charsNoSpaces.toLocaleString()}</span> without spaces
        <span className="text-faint">)</span>
        <span className="text-faint"> · </span>
        <span className="text-fg">{stats.words.toLocaleString()}</span> words
        <span className="text-faint"> · </span>
        <span className="text-fg">{stats.lines.toLocaleString()}</span> lines
      </p>
    </div>
  )
}

export default function App() {
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [view, setView] = useState<ViewMode>('inline')
  const [target, setTarget] = useState<Target>('changed')
  const [message, setMessage] = useState('')

  // Keep typing smooth while the diff catches up on long texts.
  const deferredLeft = useDeferredValue(left)
  const deferredRight = useDeferredValue(right)

  const diff = useMemo(() => buildDiff(deferredLeft, deferredRight), [deferredLeft, deferredRight])
  const leftStats = useMemo(() => textStats(left), [left])
  const rightStats = useMemo(() => textStats(right), [right])

  const bothEmpty = left === '' && right === ''
  const noDifference = !bothEmpty && diff.additions === 0 && diff.deletions === 0 && !diff.truncated
  const pending = left !== deferredLeft || right !== deferredRight

  const apply = (fn: (text: string) => string, doneMessage: string) => {
    if (target === 'original' || target === 'both') setLeft(fn(left))
    if (target === 'changed' || target === 'both') setRight(fn(right))
    setMessage(doneMessage)
  }

  const whereLabel = target === 'original' ? 'Original' : target === 'changed' ? 'Changed' : 'Both sides'

  const removeDuplicates = () => {
    let removed = 0
    if (target === 'original' || target === 'both') {
      const result = dedupeLines(left)
      removed += result.removed
      setLeft(result.text)
    }
    if (target === 'changed' || target === 'both') {
      const result = dedupeLines(right)
      removed += result.removed
      setRight(result.text)
    }
    setMessage(
      removed > 0
        ? `Removed ${removed.toLocaleString()} duplicate line${removed === 1 ? '' : 's'} from ${whereLabel}.`
        : `No duplicate lines found in ${whereLabel}.`,
    )
  }

  const swap = () => {
    setLeft(right)
    setRight(left)
    setMessage('Swapped Original and Changed.')
  }

  const clearAll = () => {
    setLeft('')
    setRight('')
    setMessage('Cleared both texts.')
  }

  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent font-mono text-[13px] font-bold text-bg">±</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">DiffNote</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className={btn} onClick={swap}>
            Swap
          </button>
          <button type="button" className={btn} onClick={clearAll} disabled={bothEmpty}>
            Clear
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-4 py-4 pb-10 sm:px-6">
        <p className="text-[12px] text-muted">
          Compare two texts, then clean them up. Everything runs in your browser. Nothing is sent to a server.
        </p>

        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title="Original" actions={<CopyButton text={left} />}>
            <textarea
              value={left}
              onChange={(event) => {
                setLeft(event.target.value)
                setMessage('')
              }}
              spellCheck={false}
              placeholder="Paste the text before changes."
              aria-label="Original text"
              className={textareaClass}
            />
          </Panel>
          <Panel title="Changed" actions={<CopyButton text={right} />}>
            <textarea
              value={right}
              onChange={(event) => {
                setRight(event.target.value)
                setMessage('')
              }}
              spellCheck={false}
              placeholder="Paste the text after changes."
              aria-label="Changed text"
              className={textareaClass}
            />
          </Panel>
        </div>

        <section className="rounded-2xl border border-line bg-panel p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Apply to</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {TARGETS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTarget(item.key)}
                  aria-pressed={target === item.key}
                  className={target === item.key ? btnActive : btn}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
            <button type="button" className={btn} onClick={removeDuplicates} disabled={bothEmpty}>
              Remove duplicate lines
            </button>
            <button
              type="button"
              className={btn}
              disabled={bothEmpty}
              onClick={() =>
                apply(
                  (text) => text.split('\n').map((line) => line.replace(/[ \t]+$/g, '')).join('\n'),
                  `Trimmed trailing spaces in ${whereLabel}.`,
                )
              }
            >
              Trim spaces
            </button>
            <button
              type="button"
              className={btn}
              disabled={bothEmpty}
              onClick={() => apply((text) => text.toLowerCase(), `Lowercased ${whereLabel}.`)}
            >
              lowercase
            </button>
            <button
              type="button"
              className={btn}
              disabled={bothEmpty}
              onClick={() => apply((text) => text.toUpperCase(), `Uppercased ${whereLabel}.`)}
            >
              UPPERCASE
            </button>
          </div>
          {message && <p className="mt-2 text-[11px] leading-5 text-muted">{message}</p>}
        </section>

        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Differences</span>
              {!bothEmpty && (
                <span className="text-[11px] text-faint">
                  <span className="text-emerald-300">+{diff.additions.toLocaleString()} added</span>
                  <span className="mx-1.5">·</span>
                  <span className="text-red-300">−{diff.deletions.toLocaleString()} removed</span>
                  {pending && <span className="ml-2 text-faint">updating…</span>}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setView('inline')}
                aria-pressed={view === 'inline'}
                className={view === 'inline' ? btnActive : btn}
              >
                Inline
              </button>
              <button
                type="button"
                onClick={() => setView('side')}
                aria-pressed={view === 'side'}
                className={view === 'side' ? btnActive : btn}
              >
                Side by side
              </button>
            </div>
          </div>

          {diff.truncated && (
            <p className="border-b border-line bg-amber-500/[0.08] px-3.5 py-2 text-[11px] leading-5 text-amber-200">
              Long text: only the first 5,000 lines are compared.
            </p>
          )}

          <div className="max-h-[65vh] min-h-[140px] overflow-auto">
            {bothEmpty ? (
              <div className="grid min-h-[140px] place-items-center px-4 text-center text-[12px] text-faint">
                Paste the original text on the left and the changed text on the right.
              </div>
            ) : (
              <>
                {noDifference && (
                  <p className="border-b border-line px-3.5 py-2 text-[12px] text-muted">No differences. Both texts are the same.</p>
                )}
                <DiffView rows={diff.rows} view={view} />
              </>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <SideStats label="Original" stats={leftStats} />
            <SideStats label="Changed" stats={rightStats} />
          </div>
          <p className="mt-2.5 border-t border-line pt-2.5 text-[11px] leading-5 text-faint">
            Diff: <span className="text-emerald-300">+{diff.additions.toLocaleString()}</span> added,{' '}
            <span className="text-red-300">−{diff.deletions.toLocaleString()}</span> removed
          </p>
        </section>
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
