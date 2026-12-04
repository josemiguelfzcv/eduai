// Reading and changing a .env file without disturbing anything else in it: comments, order, blank lines and every
// assignment that isn't being changed stay exactly as they were. Values are read the way Next.js reads them (it uses
// dotenv), short of expanding $VARIABLES, which Next does afterwards; tests/local-staging.test.ts holds this to
// Next's own loader. Nothing here prints or logs a value.

export type Entry = {
  key: string
  /** The value as dotenv parses it, before any $VARIABLE is expanded. */
  value: string
  /** Where the assignment sits in the text: from the start of its first line to the end of its last, no line break. */
  start: number
  end: number
}

const ASSIGNMENT = /^[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*=/

/**
 * A quoted value starting at the sticky position: the quote, anything but that quote (a backslash may escape one),
 * the quote again, and then nothing on that line but spaces and a comment. dotenv asks for exactly this, and treats
 * a value that fails it as unquoted text.
 */
const QUOTED: Record<string, RegExp> = Object.fromEntries(
  ["'", '"', '`'].map((q) => [
    q,
    new RegExp(`${q}(?:\\\\${q}|[^${q}])*${q}(?=[ \\t]*(?:#[^\\r\\n]*)?(?:\\r?\\n|$))`, 'y'),
  ]),
)

/** Every assignment in the file, in order. A key assigned twice appears twice; the last one is the one that counts. */
export function entriesOf(text: string): Entry[] {
  const entries: Entry[] = []
  let at = 0
  while (at < text.length) {
    let lineEnd = text.indexOf('\n', at)
    if (lineEnd === -1) lineEnd = text.length
    const line = text.slice(at, lineEnd).replace(/\r$/, '')
    const m = line.trimStart().startsWith('#') ? null : ASSIGNMENT.exec(line)
    if (!m) {
      at = lineEnd + 1
      continue
    }
    const after = at + m[0].length
    const open = after + (/^[ \t]*/.exec(line.slice(m[0].length))?.[0].length ?? 0)
    const pattern = QUOTED[text[open]]
    let value: string
    let end = at + line.length
    if (pattern && ((pattern.lastIndex = open), pattern.test(text))) {
      // It may run over several lines. Whatever follows the closing quote on its line is a comment.
      const close = pattern.lastIndex - 1
      value = text.slice(open + 1, close).replace(/\r\n?/g, '\n')
      if (text[open] === '"') value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r')
      lineEnd = text.indexOf('\n', close)
      if (lineEnd === -1) lineEnd = text.length
      end = text[lineEnd - 1] === '\r' ? lineEnd - 1 : lineEnd
    } else {
      // Unquoted: up to a # or the end of the line, without the spaces around it.
      value = (/^[^#]*/.exec(text.slice(after, end))?.[0] ?? '').trim()
      const first = value[0]
      value = value.replace(/^(['"`])([\s\S]*)\1$/, '$2')
      if (first === '"') value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r')
    }
    entries.push({ key: m[1], value, start: at, end })
    at = lineEnd + 1
  }
  return entries
}

/** What the file sets, by name. */
export function valuesOf(text: string): Map<string, string> {
  return new Map(entriesOf(text).map((e) => [e.key, e.value]))
}

/** The assignment for a key exactly as the file writes it (its last one), or null. Used to copy it elsewhere unchanged. */
export function rawAssignment(text: string, key: string): string | null {
  const found = entriesOf(text)
    .filter((e) => e.key === key)
    .at(-1)
  return found ? text.slice(found.start, found.end).trimStart() : null
}

/** Characters that mean the same to dotenv with or without quotes, and nothing to Next's $VARIABLE expansion. */
const PLAIN = /^[A-Za-z0-9_./:@%+=,?&~-]+$/

/**
 * `KEY=value`, written so that Next.js reads back exactly `value`. Most values (keys, URLs, names) need no quotes.
 * One that can't be written faithfully on one line is refused rather than stored as something else.
 */
export function assignment(key: string, value: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error(`"${key}" is not a variable name`)
  if (value === '' || PLAIN.test(value)) return `${key}=${value}`
  if (/[\r\n]/.test(value)) throw new Error(`${key}: a value with line breaks can't be set here; edit the file by hand`)
  if (value !== value.trim()) throw new Error(`${key}: the value starts or ends with a space`)
  // Next expands $NAME everywhere, quotes or not; \$ is how a literal dollar sign is written.
  const escaped = value.replace(/\$/g, '\\$')
  if (!value.includes("'")) return `${key}='${escaped}'`
  // In double quotes dotenv keeps a backslash before a quote and turns \n into a line break, so neither can be written.
  if (!value.includes('"') && !/\\[nr]/.test(value)) return `${key}="${escaped}"`
  if (!value.includes('`')) return `${key}=\`${escaped}\``
  throw new Error(`${key}: this value mixes every kind of quote; edit the file by hand`)
}

/**
 * The text with `key` assigned by `line` (a whole `KEY=value` assignment). An existing assignment is replaced where
 * it stands and any repeat of it is dropped; a new one goes at the end, under `heading` if one is given and the file
 * doesn't have it yet.
 */
export function withAssignment(text: string, key: string, line: string, heading?: string): string {
  const mine = entriesOf(text).filter((e) => e.key === key)
  if (!mine.length) {
    const body = text === '' || text.endsWith('\n') ? text : `${text}\n`
    const title = heading && !body.includes(`# ${heading}`) ? `${body === '' ? '' : '\n'}# ${heading}\n` : ''
    return `${body}${title}${line}\n`
  }
  let out = text
  // From the end, so the positions before each change stay true.
  for (const e of [...mine].reverse()) {
    out = e === mine[0] ? out.slice(0, e.start) + line + out.slice(e.end) : cut(out, e)
  }
  return out
}

/** The text without any assignment of these keys. */
export function without(text: string, keys: Iterable<string>): string {
  const gone = new Set(keys)
  let out = text
  for (const e of entriesOf(text)
    .filter((x) => gone.has(x.key))
    .reverse())
    out = cut(out, e)
  return out
}

/** Removes an assignment together with its line break. */
function cut(text: string, e: Entry) {
  let end = e.end
  if (text[end] === '\r') end++
  if (text[end] === '\n') end++
  return text.slice(0, e.start) + text.slice(end)
}
