import { useMemo, useState } from 'react'

import {
  BASES,
  BASE_LABELS,
  CATEGORIES,
  convertValue,
  formatInBase,
  formatNumber,
  formatRelative,
  parseInBase,
  parseTimestamp,
  parseTypedNumber,
  plainNumber,
  toLocalInput,
  type Base,
} from './lib/convert'

const btnBase =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-[12px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const btnSmall =
  'inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-line px-2 text-[11px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg disabled:opacity-40'
const selectBox =
  'h-10 w-full rounded-xl border border-line bg-black/25 px-3 text-[13px] text-fg outline-none focus:border-accent/50'

function CopyButton({ text, label = 'Copy', small }: { text: string; label?: string; small?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      disabled={!text}
      className={small ? btnSmall : btnBase}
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
      {copied ? 'Copied' : label}
    </button>
  )
}

function Card({
  title,
  right,
  children,
}: {
  title: string
  right?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col rounded-2xl border border-line bg-panel">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{title}</span>
        {right}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">{children}</div>
    </section>
  )
}

// ---- Unit converter ----

function UnitConverter() {
  const [categoryId, setCategoryId] = useState('length')
  const [fromId, setFromId] = useState('m')
  const [toId, setToId] = useState('ft')
  const [input, setInput] = useState('1')

  const category = CATEGORIES.find((item) => item.id === categoryId) ?? CATEGORIES[0]
  const fromUnit = category.units.find((unit) => unit.id === fromId) ?? category.units[0]
  const toUnit = category.units.find((unit) => unit.id === toId) ?? category.units[1] ?? category.units[0]
  const value = parseTypedNumber(input)
  const result = value === null ? null : convertValue(value, fromUnit, toUnit, Boolean(category.temperature))
  const temperature = Boolean(category.temperature)

  const changeCategory = (nextId: string) => {
    const next = CATEGORIES.find((item) => item.id === nextId) ?? CATEGORIES[0]
    setCategoryId(next.id)
    setFromId(next.units[0].id)
    setToId((next.units[1] ?? next.units[0]).id)
  }

  return (
    <Card
      title="Unit converter"
      right={
        <div className="flex items-center gap-2">
          <select
            value={categoryId}
            onChange={(event) => changeCategory(event.target.value)}
            aria-label="Unit category"
            className="h-8 rounded-lg border border-line bg-black/25 px-2 text-[12px] text-muted outline-none focus:border-accent/50"
          >
            {CATEGORIES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={btnBase}
            onClick={() => {
              setFromId(toUnit.id)
              setToId(fromUnit.id)
            }}
          >
            Swap
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-[11px] text-faint">
          <span>From</span>
          <select
            value={fromUnit.id}
            onChange={(event) => setFromId(event.target.value)}
            className={selectBox}
            aria-label="Convert from unit"
          >
            {category.units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name} ({unit.symbol})
              </option>
            ))}
          </select>
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            inputMode="decimal"
            spellCheck={false}
            autoComplete="off"
            placeholder="Type a number"
            className="h-12 w-full rounded-xl border border-line bg-black/25 px-3 font-mono text-[20px] text-fg outline-none placeholder:text-[13px] placeholder:font-sans placeholder:text-faint focus:border-accent/50"
            aria-label="Value to convert"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[11px] text-faint">
          <span>To</span>
          <select
            value={toUnit.id}
            onChange={(event) => setToId(event.target.value)}
            className={selectBox}
            aria-label="Convert to unit"
          >
            {category.units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name} ({unit.symbol})
              </option>
            ))}
          </select>
          <div className="flex h-12 items-center gap-2 rounded-xl border border-line bg-black/25 px-3">
            <span className="min-w-0 flex-1 truncate font-mono text-[20px] text-fg">
              {result === null ? <span className="text-faint">—</span> : formatNumber(result)}
            </span>
            <span className="shrink-0 text-[12px] text-muted">{toUnit.symbol}</span>
            <CopyButton text={result === null ? '' : plainNumber(result)} small />
          </div>
        </label>
      </div>

      {category.id === 'data' && (
        <p className="text-[11px] leading-5 text-faint">
          Data sizes use 1024 steps like your computer: 1 KB = 1024 B, 1 MB = 1024 KB.
        </p>
      )}
      {temperature && (
        <p className="text-[11px] leading-5 text-faint">
          Absolute zero is -273.15 °C (0 K). Below that is not a real temperature.
        </p>
      )}

      <div>
        <p className="mb-2 text-[11px] text-faint">All units</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {category.units.map((unit) => {
            const converted = value === null ? null : convertValue(value, fromUnit, unit, temperature)
            return (
              <li
                key={unit.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  unit.id === toUnit.id ? 'border-accent/40 bg-accent/[0.06]' : 'border-line bg-black/20'
                }`}
              >
                <span className="min-w-0 shrink-0 text-[12px] text-muted">
                  {unit.name} <span className="text-faint">({unit.symbol})</span>
                </span>
                <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
                  <span className="truncate font-mono text-[12px] text-fg">
                    {converted === null ? '—' : formatNumber(converted)}
                  </span>
                  <CopyButton text={converted === null ? '' : plainNumber(converted)} small />
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </Card>
  )
}

// ---- Base converter ----

function BaseConverter() {
  const [base, setBase] = useState<Base>(10)
  const [raw, setRaw] = useState('255')
  const value = useMemo(() => parseInBase(raw, base), [raw, base])
  const invalid = raw.trim().length > 0 && value === null

  const changeBase = (next: Base) => {
    if (value !== null) setRaw(formatInBase(value, next))
    setBase(next)
  }

  const placeholders: Record<Base, string> = { 2: '1010', 8: '755', 10: '255', 16: 'FF' }

  return (
    <Card
      title="Base converter"
      right={<span className="text-[11px] text-faint">Binary · Octal · Decimal · Hex</span>}
    >
      <div className="flex flex-wrap gap-1.5">
        {BASES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => changeBase(item)}
            aria-pressed={base === item}
            className={`h-8 rounded-lg px-3 text-[12px] font-medium transition-colors ${
              base === item ? 'bg-accent text-bg' : 'border border-line text-muted hover:border-line-strong hover:text-fg'
            }`}
          >
            {BASE_LABELS[item]} ({item})
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1.5 text-[11px] text-faint">
        <span>Number in {BASE_LABELS[base].toLowerCase()}</span>
        <input
          value={raw}
          onChange={(event) => setRaw(event.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder={placeholders[base]}
          aria-label={`Number in base ${base}`}
          className="h-12 w-full rounded-xl border border-line bg-black/25 px-3 font-mono text-[20px] text-fg outline-none placeholder:text-faint focus:border-accent/50"
        />
      </label>
      {invalid && (
        <p className="text-[12px] leading-5 text-accent">
          That is not a valid {BASE_LABELS[base].toLowerCase()} number. Use only digits of that base.
        </p>
      )}

      <div className="flex flex-col gap-2">
        {BASES.map((item) => {
          const output = value === null ? '' : formatInBase(value, item)
          return (
            <div
              key={item}
              className="flex items-center gap-2 rounded-xl border border-line bg-black/20 px-3 py-2"
            >
              <span className="w-16 shrink-0 text-[11px] uppercase tracking-[0.08em] text-faint">
                {BASE_LABELS[item].slice(0, 3)}
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-[14px] text-fg">
                {output || <span className="text-faint">—</span>}
              </span>
              <CopyButton text={output} small />
            </div>
          )
        })}
      </div>
      <p className="text-[11px] leading-5 text-faint">
        Large numbers stay exact. Prefixes like 0x, 0b and 0o are also accepted.
      </p>
    </Card>
  )
}

// ---- Unix timestamp ----

function timestampRows(ms: number | null): { label: string; value: string }[] {
  if (ms === null || !Number.isFinite(ms)) return []
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return []
  return [
    { label: 'Unix seconds', value: String(Math.floor(ms / 1000)) },
    { label: 'Unix milliseconds', value: String(ms) },
    { label: 'ISO 8601 (UTC)', value: date.toISOString() },
    { label: 'UTC', value: date.toUTCString() },
    { label: 'Your local time', value: date.toLocaleString() },
    { label: 'Relative', value: formatRelative(ms) },
  ]
}

function TimestampConverter() {
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)))
  const [dateInput, setDateInput] = useState(() => toLocalInput(Date.now()))

  const ms = parseTimestamp(tsInput)

  const onTimestampChange = (value: string) => {
    setTsInput(value)
    const parsed = parseTimestamp(value)
    setDateInput(parsed === null || !Number.isFinite(parsed) ? '' : toLocalInput(parsed))
  }

  const onDateChange = (value: string) => {
    setDateInput(value)
    if (!value) {
      setTsInput('')
      return
    }
    const parsed = new Date(value).getTime()
    if (Number.isFinite(parsed)) setTsInput(String(Math.floor(parsed / 1000)))
  }

  const useNow = () => {
    const now = Date.now()
    setTsInput(String(Math.floor(now / 1000)))
    setDateInput(toLocalInput(now))
  }

  const rows = timestampRows(ms)

  return (
    <Card
      title="Unix timestamp"
      right={
        <button type="button" className={btnBase} onClick={useNow}>
          Use now
        </button>
      }
    >
      <div className="grid gap-3">
        <label className="flex flex-col gap-1.5 text-[11px] text-faint">
          <span>Unix timestamp (seconds or milliseconds)</span>
          <input
            value={tsInput}
            onChange={(event) => onTimestampChange(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder="1766707200"
            aria-label="Unix timestamp"
            className="h-11 w-full rounded-xl border border-line bg-black/25 px-3 font-mono text-[16px] text-fg outline-none placeholder:text-faint focus:border-accent/50"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[11px] text-faint">
          <span>Or pick a date and time (your time zone)</span>
          <input
            type="datetime-local"
            step={1}
            value={dateInput}
            onChange={(event) => onDateChange(event.target.value)}
            aria-label="Date and time"
            className="h-11 w-full rounded-xl border border-line bg-black/25 px-3 text-[13px] text-fg outline-none focus:border-accent/50 [color-scheme:dark]"
          />
        </label>
      </div>

      {tsInput.trim().length > 0 && ms === null && (
        <p className="text-[12px] leading-5 text-accent">
          Could not read that timestamp. Use Unix seconds, milliseconds, or a date like 2026-12-26 09:30.
        </p>
      )}

      {rows.length > 0 ? (
        <div className="flex flex-col gap-2">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center gap-2 rounded-xl border border-line bg-black/20 px-3 py-2">
              <span className="w-28 shrink-0 text-[11px] text-faint sm:w-36">{row.label}</span>
              <span className="min-w-0 flex-1 break-words font-mono text-[12px] leading-5 text-fg">{row.value}</span>
              <CopyButton text={row.value} small />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-black/20 px-3 py-4 text-center text-[12px] text-faint">
          Type a timestamp or pick a date to see every format.
        </div>
      )}
      <p className="text-[11px] leading-5 text-faint">
        10 digits are read as seconds, 13 digits as milliseconds. A new date string is also accepted.
      </p>
    </Card>
  )
}

export default function App() {
  return (
    <div className="flex min-h-full flex-col bg-bg text-fg">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent">
            <span className="text-[14px] font-bold leading-none text-bg">⇄</span>
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">UnitFlow</span>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">Instant results</span>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">
            Convert units, number bases and timestamps as you type
          </h1>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Length, weight, data size, temperature and more — plus binary, hex and Unix time. No button to press. Every
            answer shows the moment you type.
          </p>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <UnitConverter />
          <div className="flex flex-col gap-4">
            <BaseConverter />
            <TimestampConverter />
          </div>
        </div>

        <p className="pb-6 text-[12px] leading-5 text-faint">
          Tip: press Tab after a number or use the Copy buttons to grab any answer. Everything is calculated in your
          browser, so it also works offline.
        </p>
      </main>

      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </div>
  )
}
