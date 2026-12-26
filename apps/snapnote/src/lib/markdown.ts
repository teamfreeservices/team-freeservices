// Small, safe markdown renderer with common GFM extras (tables, task lists,
// strikethrough). HTML is escaped first; links allow http(s) only.
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inline(raw: string): string {
  let text = escapeHtml(raw)
  const codes: string[] = []
  text = text.replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(`<code>${code}</code>`)
    return `\u0000${codes.length - 1}\u0000`
  })
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, href: string) => {
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`
  })
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
  text = text.replace(/\u0000(\d+)\u0000/g, (_, index: string) => codes[Number(index)] ?? '')
  return text
}

// Splits a table row into trimmed cells, dropping the outer pipes.
function tableCells(line: string): string[] {
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|')) text = text.slice(0, -1)
  return text.split('|').map((cell) => cell.trim())
}

function isTableDivider(line: string): boolean {
  const cells = tableCells(line)
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell))
}

function alignment(cell: string): string {
  if (cell.startsWith(':') && cell.endsWith(':')) return ' style="text-align:center"'
  if (cell.endsWith(':')) return ' style="text-align:right"'
  return ''
}

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (/^```/.test(line)) {
      const code: string[] = []
      i += 1
      while (i < lines.length && !/^```/.test(lines[i])) {
        code.push(lines[i])
        i += 1
      }
      i += 1
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }
    if (!line.trim()) {
      i += 1
      continue
    }
    // GFM table: header row, divider row, then body rows.
    if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const header = tableCells(line)
      const aligns = tableCells(lines[i + 1]).map(alignment)
      i += 2
      const body: string[][] = []
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        body.push(tableCells(lines[i]))
        i += 1
      }
      const headHtml = header
        .map((cell, index) => `<th${aligns[index] ?? ''}>${inline(cell)}</th>`)
        .join('')
      const bodyHtml = body
        .map(
          (row) =>
            `<tr>${header
              .map((_cell, index) => `<td${aligns[index] ?? ''}>${inline(row[index] ?? '')}</td>`)
              .join('')}</tr>`,
        )
        .join('')
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`,
      )
      continue
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      i += 1
      continue
    }
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      out.push('<hr />')
      i += 1
      continue
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ''))
        i += 1
      }
      out.push(`<blockquote>${quote.map(inline).join('<br />')}</blockquote>`)
      continue
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = []
      let hasTask = false
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*[-*+]\s+/, '')
        const task = /^\[([ xX])\]\s+(.*)$/.exec(content)
        if (task) {
          hasTask = true
          const checked = task[1].toLowerCase() === 'x'
          items.push(
            `<li class="task-item"><input type="checkbox" disabled${checked ? ' checked' : ''} /><span${
              checked ? ' class="task-done"' : ''
            }>${inline(task[2])}</span></li>`,
          )
        } else {
          items.push(`<li>${inline(content)}</li>`)
        }
        i += 1
      }
      out.push(`<ul${hasTask ? ' class="task-list"' : ''}>${items.join('')}</ul>`)
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`)
        i += 1
      }
      out.push(`<ol>${items.join('')}</ol>`)
      continue
    }
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(```|#{1,3}\s|>\s?|\s*[-*+]\s+|\s*\d+[.)]\s+|\s*(---|\*\*\*|___)\s*$)/.test(lines[i])
    ) {
      para.push(inline(lines[i]))
      i += 1
    }
    if (para.length === 0) {
      // Line looked like a block start but matched nothing above; keep it as text.
      para.push(inline(lines[i]))
      i += 1
    }
    out.push(`<p>${para.join('<br />')}</p>`)
  }
  return out.join('\n')
}
