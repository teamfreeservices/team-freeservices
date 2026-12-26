// Text diff and cleanup helpers. No dependencies, runs fully in the browser.

export type SegmentKind = 'eq' | 'del' | 'add'

export type Segment = { text: string; kind: SegmentKind }

export type DiffRow =
  | { kind: 'equal'; aLine: number; bLine: number; text: string }
  | {
      kind: 'change'
      aLine: number | null
      bLine: number | null
      delParts: Segment[] | null
      addParts: Segment[] | null
    }

export type DiffResult = {
  rows: DiffRow[]
  additions: number
  deletions: number
  truncated: boolean
}

export type TextStats = {
  charsWithSpaces: number
  charsNoSpaces: number
  words: number
  lines: number
}

export const MAX_DIFF_LINES = 5000

// LCS DP cell limit for lines. Above this, the changed middle is shown as full remove + add.
const MAX_LINE_CELLS = 4_000_000
// LCS DP cell limit for word tokens inside one changed line pair.
const MAX_WORD_CELLS = 200_000

type LineOp =
  | { type: 'equal'; text: string; aLine: number; bLine: number }
  | { type: 'del'; text: string; aLine: number }
  | { type: 'add'; text: string; bLine: number }

function splitLines(text: string): string[] {
  return text === '' ? [] : text.split('\n')
}

function countChars(text: string): number {
  return Array.from(text).length
}

export function textStats(text: string): TextStats {
  const withoutSpaces = text.replace(/\s+/g, '')
  const trimmed = text.trim()
  return {
    charsWithSpaces: countChars(text),
    charsNoSpaces: countChars(withoutSpaces),
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    lines: text === '' ? 0 : text.split('\n').length,
  }
}

function diffLines(a: string[], b: string[], lineOffset = 0): LineOp[] {
  // Trim the common prefix and suffix first so the DP table stays small.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1
    endB -= 1
  }

  const ops: LineOp[] = []
  for (let i = 0; i < start; i += 1) {
    ops.push({ type: 'equal', text: a[i], aLine: lineOffset + i + 1, bLine: lineOffset + i + 1 })
  }

  const midA = a.slice(start, endA)
  const midB = b.slice(start, endB)
  const n = midA.length
  const m = midB.length

  if (n > 0 || m > 0) {
    if (n * m > MAX_LINE_CELLS) {
      for (let i = 0; i < n; i += 1) ops.push({ type: 'del', text: midA[i], aLine: lineOffset + start + i + 1 })
      for (let j = 0; j < m; j += 1) ops.push({ type: 'add', text: midB[j], bLine: lineOffset + start + j + 1 })
    } else {
      const width = m + 1
      const dp = new Uint32Array((n + 1) * width)
      for (let i = 1; i <= n; i += 1) {
        const row = i * width
        const prev = (i - 1) * width
        const lineA = midA[i - 1]
        for (let j = 1; j <= m; j += 1) {
          if (lineA === midB[j - 1]) dp[row + j] = dp[prev + j - 1] + 1
          else dp[row + j] = dp[prev + j] >= dp[row + j - 1] ? dp[prev + j] : dp[row + j - 1]
        }
      }
      const rev: LineOp[] = []
      let i = n
      let j = m
      while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && midA[i - 1] === midB[j - 1]) {
          rev.push({ type: 'equal', text: midA[i - 1], aLine: lineOffset + start + i, bLine: lineOffset + start + j })
          i -= 1
          j -= 1
        } else if (j === 0 || (i > 0 && dp[(i - 1) * width + j] >= dp[i * width + j - 1])) {
          rev.push({ type: 'del', text: midA[i - 1], aLine: lineOffset + start + i })
          i -= 1
        } else {
          rev.push({ type: 'add', text: midB[j - 1], bLine: lineOffset + start + j })
          j -= 1
        }
      }
      for (let k = rev.length - 1; k >= 0; k -= 1) ops.push(rev[k])
    }
  }

  for (let k = 0; k < a.length - endA; k += 1) {
    ops.push({ type: 'equal', text: a[endA + k], aLine: lineOffset + endA + k + 1, bLine: lineOffset + endB + k + 1 })
  }
  return ops
}

const TOKEN_RE = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]+/gu

function tokenize(text: string): string[] {
  return text.match(TOKEN_RE) ?? []
}

function pushSegment(list: Segment[], kind: SegmentKind, text: string): void {
  if (!text) return
  const last = list[list.length - 1]
  if (last && last.kind === kind) last.text += text
  else list.push({ text, kind })
}

type WordOp = { type: SegmentKind; text: string }

function diffWordOps(a: string[], b: string[]): WordOp[] {
  const n = a.length
  const m = b.length
  const width = m + 1
  const dp = new Uint32Array((n + 1) * width)
  for (let i = 1; i <= n; i += 1) {
    const row = i * width
    const prev = (i - 1) * width
    const wordA = a[i - 1]
    for (let j = 1; j <= m; j += 1) {
      if (wordA === b[j - 1]) dp[row + j] = dp[prev + j - 1] + 1
      else dp[row + j] = dp[prev + j] >= dp[row + j - 1] ? dp[prev + j] : dp[row + j - 1]
    }
  }
  const rev: WordOp[] = []
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      rev.push({ type: 'eq', text: a[i - 1] })
      i -= 1
      j -= 1
    } else if (j === 0 || (i > 0 && dp[(i - 1) * width + j] >= dp[i * width + j - 1])) {
      rev.push({ type: 'del', text: a[i - 1] })
      i -= 1
    } else {
      rev.push({ type: 'add', text: b[j - 1] })
      j -= 1
    }
  }
  const merged: WordOp[] = []
  for (let k = rev.length - 1; k >= 0; k -= 1) {
    const op = rev[k]
    const last = merged[merged.length - 1]
    if (last && last.type === op.type) last.text += op.text
    else merged.push({ type: op.type, text: op.text })
  }
  return merged
}

// Word-level marks for a changed line pair. `a` is the old line, `b` is the new line.
function wordDiff(a: string, b: string): { del: Segment[]; add: Segment[] } {
  const del: Segment[] = []
  const add: Segment[] = []
  if (!a && !b) {
    return { del, add }
  }
  if (!a) {
    pushSegment(add, 'add', b)
    return { del, add }
  }
  if (!b) {
    pushSegment(del, 'del', a)
    return { del, add }
  }
  const ta = tokenize(a)
  const tb = tokenize(b)
  if (ta.length * tb.length > MAX_WORD_CELLS) {
    pushSegment(del, 'del', a)
    pushSegment(add, 'add', b)
    return { del, add }
  }
  for (const op of diffWordOps(ta, tb)) {
    if (op.type === 'eq') {
      pushSegment(del, 'eq', op.text)
      pushSegment(add, 'eq', op.text)
    } else if (op.type === 'del') {
      pushSegment(del, 'del', op.text)
    } else {
      pushSegment(add, 'add', op.text)
    }
  }
  return { del, add }
}

export function buildDiff(leftText: string, rightText: string): DiffResult {
  let aLines = splitLines(leftText)
  let bLines = splitLines(rightText)
  let truncated = false
  if (aLines.length > MAX_DIFF_LINES || bLines.length > MAX_DIFF_LINES) {
    truncated = true
    aLines = aLines.slice(0, MAX_DIFF_LINES)
    bLines = bLines.slice(0, MAX_DIFF_LINES)
  }

  const ops = diffLines(aLines, bLines)
  const rows: DiffRow[] = []
  let additions = 0
  let deletions = 0
  let index = 0

  while (index < ops.length) {
    const op = ops[index]
    if (op.type === 'equal') {
      rows.push({ kind: 'equal', aLine: op.aLine, bLine: op.bLine, text: op.text })
      index += 1
      continue
    }
    const dels: { text: string; aLine: number }[] = []
    const adds: { text: string; bLine: number }[] = []
    while (index < ops.length && ops[index].type !== 'equal') {
      const current = ops[index]
      if (current.type === 'del') dels.push({ text: current.text, aLine: current.aLine })
      else if (current.type === 'add') adds.push({ text: current.text, bLine: current.bLine })
      index += 1
    }
    deletions += dels.length
    additions += adds.length
    const pairs = Math.max(dels.length, adds.length)
    for (let k = 0; k < pairs; k += 1) {
      const delLine = dels[k]
      const addLine = adds[k]
      if (delLine && addLine) {
        const parts = wordDiff(delLine.text, addLine.text)
        rows.push({
          kind: 'change',
          aLine: delLine.aLine,
          bLine: addLine.bLine,
          delParts: parts.del,
          addParts: parts.add,
        })
      } else if (delLine) {
        rows.push({
          kind: 'change',
          aLine: delLine.aLine,
          bLine: null,
          delParts: [{ text: delLine.text, kind: 'del' }],
          addParts: null,
        })
      } else if (addLine) {
        rows.push({
          kind: 'change',
          aLine: null,
          bLine: addLine.bLine,
          delParts: null,
          addParts: [{ text: addLine.text, kind: 'add' }],
        })
      }
    }
  }

  return { rows, additions, deletions, truncated }
}

// Remove repeated non-empty lines, keeping the first copy. Empty lines stay.
export function dedupeLines(text: string): { text: string; removed: number } {
  if (text === '') return { text, removed: 0 }
  const seen = new Set<string>()
  const kept: string[] = []
  let removed = 0
  for (const line of text.split('\n')) {
    const key = line.trim() === '' ? '' : line
    if (key !== '') {
      if (seen.has(key)) {
        removed += 1
        continue
      }
      seen.add(key)
    }
    kept.push(line)
  }
  return { text: kept.join('\n'), removed }
}
