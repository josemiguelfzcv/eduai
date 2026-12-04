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
//   :::figure                                                 a figure Lyceo draws: one JSON object that says what to
//   {"type": "normal_distribution", ...}                      draw (lib/figures reads and checks it); never lesson text
//   :::
//
// Generated text is untrusted: nothing here produces HTML. The page escapes every piece of text it draws
// (lesson-render.ts), and a box of an unknown kind becomes a note rather than unbalancing the boxes around it.

import { figureBody, figureTitle } from './figures/block'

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
/**
 * The title of an example that is the lecture's own, said so by its title (lesson v2.4): "From your lecture: The exam
 * scores". A plain title says nothing either way: lessons written before didn't mark the lecture's examples.
 */
export const LECTURE_EXAMPLE = /^from\s+(?:your|the)\s+lectures?\b\s*(?:[:\-\u2013\u2014]\s*)?/i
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
  /**
   * A figure Lyceo draws. `raw` is its specification exactly as written; lib/figures reads and checks it before
   * anything is drawn, and nothing of it is ever shown as text. `open`: its end hasn't arrived yet (still streaming).
   */
  | { type: 'figure'; id: string; raw: string; open: boolean }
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
      /** An example the lesson says is the lecture's own: written ":::example From your lecture: <title>", shown with its own label. */
      theirs?: boolean
      /**
       * What the box was called when it was opened under a name that isn't one of the kinds ("Warning", "Proof",
       * "Intuition", "Figure"). It is drawn as the nearest kind, and called by its own name: a proof is not headed
       * "Result", nor an intuition "Watch out".
       */
      called?: string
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

/** Every name a box can be opened with: the kinds, their other names, and the "figure" older lessons used for a box. */
const KNOWN_BOXES = new Set<string>([...BOX_KINDS, ...Object.keys(BOX_ALIASES), 'figure'])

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

/**
 * A line that could be a line of a JSON object: it starts with a string, a bracket, a brace, a comma, a number that
 * is a whole token, or true, false or null. A line of prose doesn't (a JSON string can't run over a line break).
 */
const JSON_LINE = /^(?:["{}\[\],]|-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?\s*(?:[,\]}]|$)|(?:true|false|null)\b)/

const TABLE_RULE = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/

/**
 * Whether the block a ":::figure" fence opens holds a specification: its first line, once it has arrived, starts a
 * JSON object (perhaps inside a code fence a model wrapped it in). Anything else is prose, and the block is the box
 * it would always have been: a lesson written before figures existed can have a box it called "figure". `rest` is
 * what follows the fence on its own line; `from` is the line after it.
 */
function specFollows(lines: string[], from: number, rest: string) {
  if (rest.trim()) return rest.trim().startsWith('{')
  for (let j = from; j < lines.length; j++) {
    const next = lines[j].trim()
    if (next && !/^(```|~~~)/.test(next)) return next.startsWith('{')
  }
  // Nothing of it has arrived yet (the section is still being written): it will show what it is when it does.
  return true
}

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
  let figure: ReturnType<typeof figureBody> | null = null
  const closeFigure = (open: boolean) => {
    if (figure) top().blocks.push({ type: 'figure', id: id(), raw: figure.text().trim(), open })
    figure = null
  }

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
  for (let at = 0; at < lines.length; at++) {
    const raw = lines[at]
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

    if (figure) {
      // Inside a figure: its specification is kept as written, never read as lesson text, until the closing fence.
      if (/^:{3,}$/.test(trimmed)) {
        closeFigure(false)
        continue
      }
      // A blank line, or a code fence a model wrapped its JSON in, is neither part of the object nor lesson text.
      if (!trimmed || /^(```|~~~)/.test(trimmed)) continue
      if (!figure.complete() && !figure.tooLong() && JSON_LINE.test(trimmed)) {
        figure.add(raw)
        continue
      }
      // The object has ended, or this line can't belong to one (JSON never starts a line with a word), or the block
      // ran far past any figure's size: the closing fence was forgotten, or the object is broken. The figure ends
      // here and this line is lesson text, so a mistake in a figure never swallows the explanation after it.
      closeFigure(false)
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
      // A kind written with a capital (":::Definition", ":::NOTE") is the same kind: without this the fence was
      // taken for a closing one, and the box and its title were lost. Only for names the page knows; any other
      // word after a fence is read as it always was.
      const capital = fence[1] ? null : /^([A-Za-z]+)\b\s*(.*)$/.exec(fence[2])
      if (capital && KNOWN_BOXES.has(capital[1].toLowerCase())) {
        fence[1] = capital[1].toLowerCase()
        fence[2] = capital[2]
      }
      const named = fence[1]?.toLowerCase()
      const opensFigure = /^:{3,}\s*figure\b\s*(.*)$/i.exec(trimmed)
      if (opensFigure && specFollows(lines, at + 1, opensFigure[1])) {
        figure = figureBody()
        if (opensFigure[1].trim()) figure.add(opensFigure[1])
        continue
      }
      const kind = named
        ? (BOX_KINDS as readonly string[]).includes(named)
          ? (named as BoxKind)
          : (BOX_ALIASES[named] ?? 'note')
        : undefined
      if (kind) {
        const own = kind === 'example' && OWN_EXAMPLE.test(fence[2].trim())
        const theirs = kind === 'example' && !own && LECTURE_EXAMPLE.test(fence[2].trim())
        const box: Extract<Block, { type: 'box' }> = {
          type: 'box',
          id: id(),
          kind,
          // An unknown kind keeps its own name as the title when it has none ("Proof", "Intuition").
          title:
            (own ? fence[2].trim().replace(OWN_EXAMPLE, '').trim() : theirs ? fence[2].trim().replace(LECTURE_EXAMPLE, '').trim() : fence[2].trim()) ||
            (named && named !== kind && !(BOX_KINDS as readonly string[]).includes(named)
              ? named[0].toUpperCase() + named.slice(1)
              : null),
          blocks: [],
          aside: null,
          open: true,
          ...(own ? { own: true } : {}),
          ...(theirs ? { theirs: true } : {}),
          ...(named && named !== kind ? { called: named[0].toUpperCase() + named.slice(1) } : {}),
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
  // A figure whose closing fence hasn't arrived is still being written: it stays open, and nothing of it is drawn.
  if (figure) closeFigure(true)
  return root.blocks
}

/** The kind a figure block is given when its specification couldn't be read at all (containFigures). */
export const UNREADABLE_FIGURE_TYPE = 'unreadable'
const UNREADABLE_FIGURE = [':::figure', `{"type":"${UNREADABLE_FIGURE_TYPE}"}`, ':::']

const BARE_FENCE = /^:{3,}$/
const blankOrCodeFence = (t: string) => !t || /^(```|~~~)/.test(t)
/** A line that could be left of a specification: a line of JSON, or a scrap of one (a brace with a stray character). */
const jsonish = (t: string) => !/^:{3,}/.test(t) && (JSON_LINE.test(t) || t.length <= 3)
/** A line that names a field ("title": ...), or closes an object or a list: what prose doesn't look like. */
const ofAnObject = (t: string) => /"\s*:/.test(t) || /^[}\]],?$/.test(t)

/**
 * Where the remains of a broken figure block end: the index of the closing fence its writer put, when what lies
 * between `from` and that fence is the rest of a specification (lines of JSON, ending with one, among which a few
 * that aren't: a string broken over lines, a comment). -1 when there is no such fence: another block or a heading
 * comes first, or what follows is prose, which must stay in the lesson.
 */
function ownFence(lines: string[], from: number): number {
  let json = 0
  let other = 0
  let lastIsJson = false
  for (let k = from; k < lines.length && k - from < 80; k++) {
    const t = lines[k].trim()
    if (BARE_FENCE.test(t)) return json > 0 && lastIsJson && other <= Math.max(2, json / 3) ? k : -1
    if (blankOrCodeFence(t)) continue
    if (/^:{3,}/.test(t) || /^#{1,6}\s/.test(t)) return -1
    lastIsJson = jsonish(t)
    if (lastIsJson) json++
    else other++
  }
  return -1
}

/**
 * Where a run of lines that could belong to a specification ends, from `from`: the first line that is neither blank
 * nor like JSON. Blank lines at its end are left to the text that follows. If the run names no field and closes
 * nothing, it isn't taken for a specification, and the run is empty (`from` comes back).
 */
function jsonRun(lines: string[], from: number): number {
  let end = from
  while (end < lines.length && (blankOrCodeFence(lines[end].trim()) || jsonish(lines[end].trim()))) end++
  while (end > from && !lines[end - 1].trim()) end--
  return lines.slice(from, end).some((l) => ofAnObject(l.trim())) ? end : from
}

/** The ":::figure" fence lines of a text that aren't inside a code block, with what follows the fence on its line. */
function figureFences(lines: string[]): Map<number, string> {
  const out = new Map<number, string>()
  let code = false
  lines.forEach((line, i) => {
    const trimmed = line.trim()
    if (/^(```|~~~)/.test(trimmed)) code = !code
    const opens = code ? null : /^:{3,}\s*figure\b\s*(.*)$/i.exec(trimmed)
    if (opens) out.set(i, opens[1])
  })
  return out
}

/**
 * A section's text in which no figure block spills into the lesson. The parser gives a figure up at the first line
 * that can't belong to a JSON object, so that a figure never swallows the explanation after it. What is left of a
 * broken specification, up to the closing fence its writer did put, would then be read as lesson text and shown to
 * the student as it stands. Here such a block is replaced whole, from its opening fence through its own closing
 * fence, by a block that says only that it couldn't be read: the page says a figure belongs there, the checks report
 * it, and the explanation around it reads as it was written. Prose is never taken for part of a figure: where no
 * closing fence of its own follows the remains (ownFence), only lines that still look like the object go with it.
 *
 * A block the parser reads to its closing fence is left exactly as it is, whether or not its specification is valid;
 * so is one still being written, and one whose object is whole and followed by prose (its closing fence forgotten).
 * Text without a broken figure comes back as the same string.
 */
export function containFigures(source: string): string {
  if (!/^[ \t]*:{3,}\s*figure\b/im.test(source)) return source
  const lines = source.split('\n')
  const fences = figureFences(lines)
  const out: string[] = []
  let changed = false
  const setAside = (through: number) => {
    out.push(...UNREADABLE_FIGURE)
    changed = true
    return through - 1
  }
  for (let i = 0; i < lines.length; i++) {
    const rest = fences.get(i)
    if (rest === undefined) {
      out.push(lines[i])
      continue
    }
    if (!specFollows(lines, i + 1, rest)) {
      // Not a specification by its first line. With a title after the fence it is a box of prose a lesson called
      // "figure", as lessons had before figures existed. A fence alone on its line is a figure that went wrong: a
      // block with nothing in it, one made of lines of JSON (its opening brace lost), or one never written, whose
      // fence would otherwise open a box around the explanation that follows. Only what is the figure's goes.
      if (rest.trim()) {
        out.push(lines[i])
        continue
      }
      let first = i + 1
      while (first < lines.length && blankOrCodeFence(lines[first].trim())) first++
      const fence = first >= lines.length ? -1 : BARE_FENCE.test(lines[first].trim()) ? first : ownFence(lines, i + 1)
      const end = fence >= 0 ? fence + 1 : jsonRun(lines, i + 1)
      const body = lines.slice(i + 1, fence >= 0 ? fence : end).map((l) => l.trim()).filter((t) => !blankOrCodeFence(t))
      i = setAside(fence === first || (body.filter(jsonish).length >= 2 && body.some(ofAnObject)) ? end : i + 1)
      continue
    }
    // The block as the parser reads it: up to its closing fence, or to the first line that can't belong to it.
    const body = figureBody()
    if (rest.trim()) body.add(rest)
    let j = i + 1
    let closed = false
    for (; j < lines.length; j++) {
      const t = lines[j].trim()
      if (BARE_FENCE.test(t)) {
        closed = true
        break
      }
      if (blankOrCodeFence(t)) continue
      if (body.complete() || body.tooLong() || !JSON_LINE.test(t)) break
      body.add(lines[j])
    }
    if (closed || j >= lines.length) {
      const end = closed ? j + 1 : j
      out.push(...lines.slice(i, end))
      i = end - 1
      continue
    }
    // The parser gives the figure up at line j. What is left of the object goes with it: everything up to the
    // block's own closing fence, or failing one, the lines that still look like the object (after one that doesn't,
    // such as the end of a string broken over two lines). Prose stays.
    const fence = ownFence(lines, j)
    const from = jsonish(lines[j].trim()) ? j : j + 1
    const run = fence >= 0 ? fence + 1 : jsonRun(lines, from)
    const end = fence >= 0 || run > from ? run : j
    if (end === j && body.complete() && !body.tooLong()) {
      // A whole object followed by prose: only its closing fence was forgotten, and the parser reads it as it is.
      out.push(...lines.slice(i, j))
      i = j - 1
    } else i = setAside(end)
  }
  return changed ? out.join('\n') : source
}

/**
 * A section's text with every figure block set aside: each one, readable or not, replaced by the block that says
 * only that a figure belongs there and couldn't be drawn. A block runs from its opening fence to the next closing
 * fence (unless another block or a heading comes first: then to the end of the lines that could be its object).
 * Where containFigures is careful never to take prose for part of a figure, this takes everything up to that fence.
 * It is the last resort for a draft, as its writer sent it, that fails its checks because of what a figure block did
 * to the text around it, and it is used only if what it leaves passes those checks (section-writer.ts): the
 * explanation is kept, the figure is given up.
 */
export function setAsideFigures(draft: string): string {
  const source = draft.replace(/\r\n?/g, '\n')
  if (!/^[ \t]*:{3,}\s*figure\b/im.test(source)) return source
  const lines = source.split('\n')
  const fences = figureFences(lines)
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!fences.has(i)) {
      out.push(lines[i])
      continue
    }
    let end = -1
    for (let k = i + 1; k < lines.length && k - i <= 80; k++) {
      const t = lines[k].trim()
      if (BARE_FENCE.test(t)) {
        end = k + 1
        break
      }
      if (/^:{3,}/.test(t) || /^#{1,6}\s/.test(t)) break
    }
    if (end < 0) {
      end = i + 1
      while (end < lines.length && (blankOrCodeFence(lines[end].trim()) || JSON_LINE.test(lines[end].trim()))) end++
      // Blank lines after what was read stay with the text that follows.
      while (end > i + 1 && !lines[end - 1].trim()) end--
    }
    out.push(...UNREADABLE_FIGURE)
    i = end - 1
  }
  return out.join('\n')
}

/** Every figure block in reading order, at any depth (a figure can sit inside a box). */
export function figuresOf(blocks: Block[]): Extract<Block, { type: 'figure' }>[] {
  return blocks.flatMap((b) =>
    b.type === 'figure' ? [b] : b.type === 'box' ? [...figuresOf(b.blocks), ...(b.aside ? figuresOf([b.aside]) : [])] : [],
  )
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
    case 'figure': {
      const title = figureTitle(b.raw)
      return title ? `Figure: ${title}` : 'Figure'
    }
    case 'box':
      return [b.title ?? '', ...b.blocks.map(blockText), b.aside ? blockText(b.aside) : ''].filter(Boolean).join(' ')
  }
}

/** Reading time of a written section, at 200 words a minute for prose and slower for math. */
export function readingMinutes(source: string) {
  const words = source
    // A figure is looked at and tried, not read word by word: about half a minute each.
    .replace(/^:{3,}[ \t]*figure\b[ \t]*(?:\n\s*)?(?:(?:```|~~~)[a-z]*\s*)?\{[\s\S]*?(?:^:{3,}[ \t]*$|(?![\s\S]))/gim, `\n${'figure '.repeat(100)}\n`)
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

/**
 * What a reader is looking at, to hold it in place while the page around it changes size: the first block that
 * starts at or below the top of the view. It is all on screen, so holding it holds the passage being read; the
 * block the view starts inside may be mostly gone above the view, and may be the very thing that is changing size
 * (a figure). When nothing starts below the top of the view (the view is inside the lesson's last block), that
 * block is all there is to hold.
 */
export function pinAt<B extends { top: number; height: number }>(scrollTop: number, blocks: B[]): B | null {
  return blocks.find((b) => b.top >= scrollTop - 0.5) ?? blocks[blocks.length - 1] ?? null
}

/** The scroll position that puts an anchor back where it was, after the layout changed. */
export function scrollFor(anchor: ReadingAnchor, block: { top: number; height: number } | undefined) {
  if (!block) return null
  return Math.max(0, Math.round(block.top + anchor.offset * block.height))
}
