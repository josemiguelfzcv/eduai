// The written lesson of a lecture: its outline, and the text of each section as blocks the page draws. Pure and
// browser-safe: the parser runs on a section's stored text and on a section still being written (streamed), so an
// unfinished box or formula simply shows as far as it has gone.
//
// The model writes each section in a small Markdown dialect:
//
//   Plain paragraphs, **bold**, *italic*, inline math $...$ (or \(...\)) and display math on its own lines:
//   $$ ... $$ (or \[ ... \])
//   - bulleted and 1. numbered lists; a numbered list interrupted by a formula keeps counting after it
//   | tables | with a header row | and a |---| separator row |
//   ### A subheading
//   ```code```, kept as written
//   :::definition What is a moment generating function?      boxes: definition, theorem, example, note,
//   ...                                                       takeaways, practice; ":::" alone closes the box
//   :::takeaways                                              a box inside an example becomes its side note
//   - ...
//   :::
//   :::
//
// Generated text is untrusted: nothing here produces HTML. The page escapes every piece of text it draws
// (lesson-render.ts), and a box of an unknown kind becomes a note rather than unbalancing the boxes around it.

/** introduction: the lesson's opening, which orients the student (what, why, the problem, what's needed, the map). */
export type SectionKind = 'introduction' | 'foundations' | 'concept' | 'derivation' | 'example' | 'practice' | 'summary'

export type OutlineSection = {
  id: string
  title: string
  goal: string
  kind: SectionKind
  skillIds: number[]
  pages: number[]
  minutes: number
  /** Lesson v2: the names of the plan's concepts this section is responsible for teaching. */
  concepts?: string[]
  /** Lesson v2: whether the section must work an example with concrete numbers. */
  workedExample?: boolean
}

export const BOX_KINDS = ['definition', 'theorem', 'example', 'note', 'takeaways', 'practice'] as const
/** The title of an example Lyceo made up itself, rather than one from the lecture: "Lyceo example: Two scores". */
export const OWN_EXAMPLE = /^lyceo(?:['\u2019]s)?(?:\s+own)?\s+example\b\s*(?:[:\-\u2013\u2014]\s*)?/i
export type BoxKind = (typeof BOX_KINDS)[number]

export type TableAlign = 'left' | 'center' | 'right' | null

export type Block =
  | { type: 'paragraph'; id: string; text: string }
  | { type: 'heading'; id: string; text: string }
  /** `start`: the number of the first item of a numbered list (it goes on counting after a formula). */
  | { type: 'list'; id: string; ordered: boolean; start: number; items: string[] }
  | { type: 'math'; id: string; tex: string }
  | { type: 'table'; id: string; header: string[]; align: TableAlign[]; rows: string[][] }
  | { type: 'code'; id: string; text: string }
  | {
      type: 'box'
      id: string
      kind: BoxKind
      title: string | null
      blocks: Block[]
      aside: Block | null
      open: boolean
      /** An example of Lyceo's own, not the lecture's: written ":::example Lyceo example: <title>", shown with its own label. */
      own?: boolean
    }

type Container = { blocks: Block[]; box: Extract<Block, { type: 'box' }> | null }

/** Other names models give boxes, read as the nearest kind the page draws. */
const BOX_ALIASES: Record<string, BoxKind> = {
  warning: 'note',
  caution: 'note',
  pitfall: 'note',
  mistake: 'note',
  tip: 'note',
  remark: 'note',
  important: 'note',
  intuition: 'note',
  lemma: 'theorem',
  proposition: 'theorem',
  corollary: 'theorem',
  result: 'theorem',
  formula: 'theorem',
  proof: 'theorem',
  exercise: 'practice',
  problem: 'practice',
  check: 'practice',
  summary: 'takeaways',
}

/**
 * The cells of a table row, split on the pipes that separate cells: not on an escaped \| nor inside $...$, where a
 * pipe is part of the formula (|x|, P(A | B)).
 */
export function tableCells(line: string): string[] {
  let row = line.trim()
  if (row.startsWith('|')) row = row.slice(1)
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1)
  const cells: string[] = []
  let cell = ''
  let math = false
  for (let i = 0; i < row.length; i++) {
    const c = row[i]
    if (c === '\\' && row[i + 1] === '|') {
      cell += '|'
      i++
    } else if (c === '\\') {
      cell += c + (row[i + 1] ?? '')
      i++
    } else if (c === '$') {
      math = !math
      cell += c
    } else if (c === '|' && !math) {
      cells.push(cell.trim())
      cell = ''
    } else cell += c
  }
  cells.push(cell.trim())
  return cells
}

const TABLE_RULE = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/

/** Parses a section's text into blocks. Ids are `${sectionId}-b${n}` in reading order, stable as text is appended. */
export function parseSection(sectionId: string, source: string): Block[] {
  const root: Container = { blocks: [], box: null }
  const stack: Container[] = [root]
  let n = 0
  const id = () => `${sectionId}-b${++n}`
  const top = () => stack[stack.length - 1]

  let paragraph: string[] = []
  let list: { ordered: boolean; start: number; items: string[] } | null = null
  let math: { lines: string[]; close: '$$' | '\\]' } | null = null
  let code: string[] | null = null
  let table: string[] = []

  const flushParagraph = () => {
    if (paragraph.length) top().blocks.push({ type: 'paragraph', id: id(), text: paragraph.join(' ').trim() })
    paragraph = []
  }
  const flushList = () => {
    if (list?.items.length)
      top().blocks.push({ type: 'list', id: id(), ordered: list.ordered, start: list.start, items: list.items })
    list = null
  }
  const flushTable = () => {
    if (!table.length) return
    const [head, rule, ...body] = table
    if (rule !== undefined && TABLE_RULE.test(rule.trim())) {
      const header = tableCells(head)
      const align: TableAlign[] = tableCells(rule).map((c) =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null,
      )
      // Every row as wide as the header: short rows are padded, long ones cut.
      const rows = body.map((r) => {
        const cells = tableCells(r).slice(0, header.length)
        return [...cells, ...Array(Math.max(0, header.length - cells.length)).fill('')]
      })
      top().blocks.push({ type: 'table', id: id(), header, align: align.slice(0, header.length), rows })
    } else {
      // Pipes without a header rule are not a table: shown as the text they are (the checks report it).
      top().blocks.push({ type: 'paragraph', id: id(), text: table.map((l) => l.trim()).join(' ') })
    }
    table = []
  }
  const flush = () => {
    flushParagraph()
    flushList()
    flushTable()
  }
  /**
   * A numbered list that resumes right after a formula (or several) goes on counting from the list before it, so
   * "1. ... $$...$$ 2. ..." reads 1, 2 and not 1, 1.
   */
  const startOf = (written: number) => {
    const blocks = top().blocks
    let i = blocks.length - 1
    while (i >= 0 && blocks[i].type === 'math') i--
    const before = blocks[i]
    if (i < blocks.length - 1 && before?.type === 'list' && before.ordered) {
      const next = before.start + before.items.length
      return written <= 1 || written < next ? next : written
    }
    return written
  }

  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  for (const raw of lines) {
    const line = raw.trimEnd()
    const trimmed = line.trim()

    if (code) {
      // Inside a code block: kept as written until the closing fence.
      if (/^(```|~~~)/.test(trimmed)) {
        top().blocks.push({ type: 'code', id: id(), text: code.join('\n') })
        code = null
      } else code.push(raw)
      continue
    }

    if (math) {
      // Inside display math: until a line ending in $$ (or \] when it opened with \[).
      if (trimmed.endsWith(math.close)) {
        math.lines.push(trimmed.slice(0, -math.close.length))
        top().blocks.push({ type: 'math', id: id(), tex: math.lines.join('\n').trim() })
        math = null
      } else math.lines.push(line)
      continue
    }

    if (/^(```|~~~)/.test(trimmed)) {
      flush()
      code = []
      continue
    }

    if (trimmed.startsWith('|')) {
      flushParagraph()
      flushList()
      table.push(trimmed)
      continue
    }
    flushTable()

    const fence = /^:{3,}\s*([a-z]+)?\s*(.*)$/.exec(trimmed)
    if (fence) {
      flush()
      const named = fence[1]?.toLowerCase()
      const kind = named
        ? (BOX_KINDS as readonly string[]).includes(named)
          ? (named as BoxKind)
          : (BOX_ALIASES[named] ?? 'note')
        : undefined
      if (kind) {
        const own = kind === 'example' && OWN_EXAMPLE.test(fence[2].trim())
        const box: Extract<Block, { type: 'box' }> = {
          type: 'box',
          id: id(),
          kind,
          // An unknown kind keeps its own name as the title when it has none ("Proof", "Intuition").
          title:
            (own ? fence[2].trim().replace(OWN_EXAMPLE, '').trim() : fence[2].trim()) ||
            (named && named !== kind && !(BOX_KINDS as readonly string[]).includes(named)
              ? named[0].toUpperCase() + named.slice(1)
              : null),
          blocks: [],
          aside: null,
          open: true,
          ...(own ? { own: true } : {}),
        }
        const parent = top()
        // Takeaways inside an example sit beside it rather than inside its text.
        if (kind === 'takeaways' && parent.box?.kind === 'example' && !parent.box.aside) parent.box.aside = box
        else parent.blocks.push(box)
        stack.push({ blocks: box.blocks, box })
      } else if (!kind && stack.length > 1) {
        const closed = stack.pop()!
        if (closed.box) closed.box.open = false
      }
      continue
    }

    const opener = trimmed.startsWith('$$') ? '$$' : trimmed.startsWith('\\[') ? '\\[' : null
    if (opener) {
      flushParagraph()
      flushList()
      const close = opener === '$$' ? '$$' : '\\]'
      const rest = trimmed.slice(2)
      if (rest.endsWith(close) && rest.length > close.length)
        top().blocks.push({ type: 'math', id: id(), tex: rest.slice(0, -close.length).trim() })
      else math = { lines: [rest], close }
      continue
    }

    if (!trimmed) {
      flush()
      continue
    }

    // A horizontal rule separates nothing the page doesn't already separate.
    if (/^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$/.test(trimmed)) {
      flush()
      continue
    }

    const heading = /^#{1,6}\s+(.*)$/.exec(trimmed)
    if (heading) {
      flush()
      top().blocks.push({ type: 'heading', id: id(), text: heading[1].trim() })
      continue
    }

    const item = /^(?:([-*•+])|(\d+)[.)])\s+(.*)$/.exec(trimmed)
    if (item) {
      flushParagraph()
      const ordered = !!item[2]
      if (list && list.ordered !== ordered) flushList()
      if (!list) list = { ordered, start: ordered ? startOf(Number(item[2])) : 1, items: [] }
      list.items.push(item[3])
      continue
    }

    const quote = /^>\s?(.*)$/.exec(trimmed)
    if (quote) {
      // A quoted line reads as the text it quotes.
      flushList()
      if (quote[1].trim()) paragraph.push(quote[1].trim())
      continue
    }

    if (list && /^\s{2,}\S/.test(line)) {
      // An indented line continues the last list item.
      list.items[list.items.length - 1] += ` ${trimmed}`
      continue
    }
    flushList()
    paragraph.push(trimmed)
  }
  flush()
  // An unfinished formula or code block (still streaming) shows what has arrived so far.
  if (math) top().blocks.push({ type: 'math', id: id(), tex: math.lines.join('\n').trim() })
  if (code) top().blocks.push({ type: 'code', id: id(), text: code.join('\n') })
  return root.blocks
}

/** Every block id in reading order, nested boxes included. */
export function blockIds(blocks: Block[]): string[] {
  const out: string[] = []
  for (const b of blocks) {
    out.push(b.id)
    if (b.type === 'box') {
      out.push(...blockIds(b.blocks))
      if (b.aside) out.push(...blockIds([b.aside]))
    }
  }
  return out
}

/**
 * Formulas written side by side in one display (separated by \\qquad at the top level) as separate formulas, so each
 * sits in its own frame. Anything with an environment or a single formula stays whole.
 */
export function splitDisplayMath(tex: string): string[] {
  if (/\\begin\{/.test(tex)) return [tex]
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i]
    if (c === '\\' && tex.startsWith('\\qquad', i) && depth === 0 && !/[a-zA-Z]/.test(tex[i + 6] ?? '')) {
      parts.push(tex.slice(start, i))
      start = i + 6
      i += 5
    } else if (c === '\\') i++
    else if (c === '{') depth++
    else if (c === '}') depth = Math.max(0, depth - 1)
  }
  parts.push(tex.slice(start))
  const clean = parts.map((p) => p.trim()).filter(Boolean)
  return clean.length >= 2 && clean.length <= 4 ? clean : [tex]
}

/** The plain words of a block, for quoting it in a question. */
export function blockText(b: Block): string {
  switch (b.type) {
    case 'paragraph':
    case 'heading':
      return b.text
    case 'list':
      return b.items.join(' ')
    case 'math':
      return `$$${b.tex}$$`
    case 'table':
      return [b.header, ...b.rows].map((r) => r.join(' | ')).join('; ')
    case 'code':
      return b.text
    case 'box':
      return [b.title ?? '', ...b.blocks.map(blockText), b.aside ? blockText(b.aside) : ''].filter(Boolean).join(' ')
  }
}

/** Reading time of a written section, at 200 words a minute for prose and slower for math. */
export function readingMinutes(source: string) {
  const words = source
    .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, ' formula formula formula ')
    .split(/\s+/)
    .filter(Boolean)
  return Math.max(1, Math.round(words.length / 200))
}

/** Checks an outline the model wrote: ids s1, s2, ... in order, titles present, at most 12 sections. */
export function cleanOutline(
  raw: { title?: unknown; goal?: unknown; kind?: unknown; skillIds?: unknown; pages?: unknown; minutes?: unknown }[],
  known: { skillIds: Set<number>; pages: Set<number> },
): OutlineSection[] {
  const kinds: SectionKind[] = ['introduction', 'foundations', 'concept', 'derivation', 'example', 'practice', 'summary']
  return raw
    .map((s) => ({
      title: String(s.title ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120),
      goal: String(s.goal ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300),
      kind: (kinds.includes(s.kind as SectionKind) ? s.kind : 'concept') as SectionKind,
      skillIds: [...new Set(((s.skillIds as unknown[]) ?? []).map(Number).filter((id) => known.skillIds.has(id)))],
      pages: [...new Set(((s.pages as unknown[]) ?? []).map(Number).filter((p) => known.pages.has(p)))].sort(
        (x, y) => x - y,
      ),
      minutes: Math.min(30, Math.max(2, Math.round(Number(s.minutes) || 5))),
    }))
    .filter((s) => s.title)
    .slice(0, 12)
    .map((s, i) => ({ id: `s${i + 1}`, ...s }))
}

// ---------- reading position ----------

/** Where the student is reading: the block at the top of the view, and how far down it the view starts (0 to 1). */
export type ReadingAnchor = { section: string; block: string; offset: number }

/**
 * The anchor for a scroll position, from the blocks' tops and heights relative to the scroll container's content.
 * The first block whose bottom is below the view's top is the one being read.
 */
export function anchorAt(
  scrollTop: number,
  blocks: { id: string; section: string; top: number; height: number }[],
): ReadingAnchor | null {
  for (const b of blocks) {
    if (b.top + b.height > scrollTop + 1) {
      const offset = b.height > 0 ? Math.min(1, Math.max(0, (scrollTop - b.top) / b.height)) : 0
      return { section: b.section, block: b.id, offset: Math.round(offset * 1000) / 1000 }
    }
  }
  const last = blocks[blocks.length - 1]
  return last ? { section: last.section, block: last.id, offset: 1 } : null
}

/** The scroll position that puts an anchor back where it was, after the layout changed. */
export function scrollFor(anchor: ReadingAnchor, block: { top: number; height: number } | undefined) {
  if (!block) return null
  return Math.max(0, Math.round(block.top + anchor.offset * block.height))
}
