// The text of a figure block (:::figure ... :::) before anyone knows what kind of figure it is: where it ends, and
// how its JSON is read. Nothing here knows the kinds of figure, so the lesson's parser can use it without loading them.

/** The most a figure's specification may hold. Past it the block is closed, and what follows is lesson text again. */
export const FIGURE_MAX_CHARS = 4000

/**
 * How many figures a section draws: its first two. A figure is something to stop at and try; with more than two in a
 * section the explanation between them gets lost, and the page gets heavy. One past the limit is not drawn (the page
 * says a figure belongs there and goes on), and the checks report it, so nothing a section says is thrown away.
 */
export const FIGURES_PER_SECTION = 2

/**
 * The body of a figure block as its lines arrive: it knows when its JSON object has ended (braces outside strings
 * are back to none), so a forgotten closing fence can't make the rest of the section part of the figure.
 */
export function figureBody() {
  const lines: string[] = []
  let size = 0
  let depth = 0
  let started = false
  let inString = false
  let escaped = false
  return {
    add(line: string) {
      lines.push(line)
      size += line.length + 1
      for (const c of line) {
        if (inString) {
          if (escaped) escaped = false
          else if (c === '\\') escaped = true
          else if (c === '"') inString = false
        } else if (c === '"') inString = true
        else if (c === '{') {
          depth++
          started = true
        } else if (c === '}') depth = Math.max(0, depth - 1)
      }
    },
    complete: () => started && depth === 0 && !inString,
    tooLong: () => size > FIGURE_MAX_CHARS,
    text: () => lines.join('\n'),
  }
}

const HEX4 = /^[0-9a-fA-F]{4}$/
const LETTER = /[A-Za-z]/

/**
 * A specification's text with the backslashes of TeX doubled where its writer forgot to. JSON has escapes of its
 * own, and TeX written into it unescaped is misread in two ways: "$\sigma$" is not JSON at all, and "$\beta$",
 * "$\nu$", "$\theta$", "$\frac{1}{2}$" are read without complaint as a backspace, a line break, a tab or a form feed
 * followed by "eta", "u", "heta" and "rac{1}{2}", which would then be drawn as different math. So a backslash that
 * can't be a JSON escape is doubled, and inside a formula ($...$) one that could be either is taken as TeX when a
 * letter follows it. Backslashes that are already doubled are left as they are.
 */
export function texInJson(text: string): string {
  let out = ''
  let inString = false
  let inMath = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      inString = !inString
      inMath = false
      out += c
      continue
    }
    if (c === '$' && inString) inMath = !inMath
    if (c !== '\\') {
      out += c
      continue
    }
    const next = text[i + 1] ?? ''
    if (next === '\\' || next === '"' || next === '/') {
      out += c + next
      i++
      // Already doubled: \\$ is a dollar sign written as text, and \\( and \\) open and close a formula.
      const after = text[i + 1] ?? ''
      if (next === '\\' && after === '$') {
        out += after
        i++
      } else if (next === '\\' && (after === '(' || after === ')')) inMath = after === '('
      continue
    }
    if (next === 'u' && HEX4.test(text.slice(i + 2, i + 6))) {
      out += text.slice(i, i + 6)
      i += 5
      continue
    }
    if ('bfnrt'.includes(next) && next && !(inMath && LETTER.test(text[i + 2] ?? ''))) {
      out += c + next
      i++
      continue
    }
    if (next === '$') {
      // An escaped dollar sign (\$) is text, not the start or end of a formula.
      out += '\\\\$'
      i++
      continue
    }
    if (next === '(' || next === ')') inMath = next === '('
    out += '\\\\'
  }
  return out
}

/**
 * The JSON object a figure block holds, or why there is none. Whatever surrounds the object (a code fence a model
 * wrapped it in, a label after the opening fence) is not part of it. Never throws.
 */
export function readSpecJson(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  const from = raw.indexOf('{')
  const to = raw.lastIndexOf('}')
  if (from < 0 || to <= from) return { ok: false, message: 'There is no JSON object in the block.' }
  let value: unknown
  try {
    value = JSON.parse(texInJson(raw.slice(from, to + 1)))
  } catch (err) {
    return { ok: false, message: `The specification isn't JSON: ${err instanceof Error ? err.message : String(err)}` }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, message: 'The specification must be one JSON object.' }
  return { ok: true, value: value as Record<string, unknown> }
}

/**
 * The kind a specification says it is, read off its text without parsing it: enough to hold a place of the right
 * size before the figure's own code has arrived, or while its last lines are still being written. Nothing is decided
 * by it (what is drawn is decided by the checked specification), and a kind nobody knows is just a name.
 */
export function figureKind(raw: string): string | null {
  return /"type"\s*:\s*"([a-z][a-z0-9_]{0,40})"/.exec(raw)?.[1] ?? null
}

/** A figure's title, for naming it in a quote or a digest without reading the rest of its specification. */
export function figureTitle(raw: string): string | null {
  const read = readSpecJson(raw)
  const title = read.ok ? read.value.title : null
  return typeof title === 'string' && title.trim() ? title.replace(/\s+/g, ' ').trim().slice(0, 120) : null
}
