import katex from 'katex'

// Inline text of a written lesson or an Ask Lyceo answer, as safe HTML: everything is escaped, then **bold**,
// *italic* and $math$ are drawn. Display math ($$...$$ on its own lines) is a block of its own (renderDisplayMath).

/** Formulas come from generated text, so KaTeX never trusts them (no links, no raw HTML or styles from \\href and the like). */
const KATEX = { throwOnError: false, trust: false } as const

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const emphasis = (html: string) =>
  html
    .replace(/\*\*(\S(?:[^*]*?\S)?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(\S(?:[^*]*?\S)?)\*(?![*\w])/g, '$1<em>$2</em>')

/** Inline formulas: $...$, or \\(...\\) the way some models write them; $$...$$ inside a line is drawn as a display. */
export const INLINE_MATH = /(\$\$[^$]+\$\$|\$[^$\n]+\$|\\\([^\n]+?\\\))/g

export function renderInline(src: string): string {
  const parts = src.split(INLINE_MATH)
  return parts
    .map((part, i) => {
      if (part.length > 4 && part.startsWith('$$') && part.endsWith('$$'))
        return katex.renderToString(part.slice(2, -2), { ...KATEX, displayMode: true })
      const tex =
        part.length > 2 && part.startsWith('$') && part.endsWith('$')
          ? part.slice(1, -1)
          : part.length > 4 && part.startsWith('\\(') && part.endsWith('\\)')
            ? part.slice(2, -2)
            : null
      if (tex !== null) {
        // Punctuation right after a formula stays on its line.
        const html = katex.renderToString(tex, KATEX)
        const stuck = /^[.,;:!?)\]]+/.exec(parts[i + 1] ?? '')?.[0]
        if (!stuck) return html
        parts[i + 1] = parts[i + 1].slice(stuck.length)
        return `<span class="whitespace-nowrap">${html}${escapeHtml(stuck)}</span>`
      }
      return emphasis(escapeHtml(part))
    })
    .join('')
}

export function renderDisplayMath(tex: string): string {
  return katex.renderToString(tex, { ...KATEX, displayMode: true })
}
