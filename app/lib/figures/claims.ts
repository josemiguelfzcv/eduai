import { buildBst, searchBst, type BstSpec } from './bst'
import { num } from './common'
import { surfaceOf, type GradientSpec } from './gradient'
import { intervalProbability, normalWindow, type NormalSpec } from './normal'
import { figureDef, type FigureSpec } from './registry'

// What a section says about its figure, held against what the figure computes. A figure draws numbers from trusted
// code (an area, a count of comparisons, a gradient); the text around it is written by a model. Where the text
// states one of those numbers for the configuration the figure opens in, the two can be compared exactly, and a
// student who reads "0.75" beside a figure that shows 0.6827 has been taught something false.
//
// Only what can be read without guessing is compared: a probability written for an interval with numbers at both
// ends, a count of comparisons for a search for a given value, a gradient or a value of f at a given point. A claim
// about the configuration the figure opens in must be what the figure computes there (or in a state the student can
// bring it to with the same configuration): otherwise it contradicts the figure. A claim about another
// configuration is counted when it agrees and left alone when it doesn't: the text may be speaking of another
// example. So a contradiction reported here is one, and silence is not a proof that everything agrees.

export type FigureClaim = {
  /** What the text speaks of: "P(60 <= X <= 80)", "comparisons to search for 60", "the gradient at (1.5, 1)". */
  what: string
  /** The value the text gives it, as written. */
  said: string
  /** What the figure computes for it. */
  computed: string
  verdict: 'agrees' | 'contradicts'
}

/** A section's teaching text as it is compared: its prose in one piece, and each of its formulas on its own. */
export type SaidAboutFigure = { prose: string; formulas: string[] }

const NUM = '-?\\d+(?:\\.\\d+)?'
const PROB = '(?:\\d+(?:\\.\\d+)?%|0?\\.\\d+|[01](?:\\.0+)?)'

/** TeX and prose made plain enough to match: relations as <=, >=, ≈; spacing and sizing commands and braces gone. */
export function plainMath(text: string): string {
  return text
    .replace(/\\(?:left|right|bigl|bigr|Bigl|Bigr|big|Big|displaystyle)(?![A-Za-z])|\\[,;!: ]/g, ' ')
    .replace(/\\(?:leqslant|leq|le)(?![A-Za-z])/g, '<=')
    .replace(/\\(?:geqslant|geq|ge)(?![A-Za-z])/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/\\(?:approx|simeq)(?![A-Za-z])/g, '≈')
    .replace(/\\nabla(?![A-Za-z])/g, '∇')
    .replace(/\\q?quad(?![A-Za-z])/g, ' ; ')
    .replace(/[−–]/g, '-')
    .replace(/\\%/g, '%')
    .replace(/[${}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const decimalsOf = (written: string) => (written.split('.')[1] ?? '').replace(/\D/g, '').length

/** A probability as the text wrote it: "0.6827", ".68", "68%", "68.27%". */
function probability(written: string): { value: number; decimals: number } {
  if (written.endsWith('%')) return { value: Number(written.slice(0, -1)) / 100, decimals: decimalsOf(written.slice(0, -1)) + 2 }
  return { value: Number(written), decimals: decimalsOf(written) }
}

/** Whether a number written with some decimals is the value, rounded or cut to that many. */
const isRounded = (said: number, decimals: number, value: number) => Math.abs(said - value) <= 0.6 * 10 ** -decimals + 1e-9
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9

/** The last term of a chain of equalities ("= 2(1.5) = 3"), without the punctuation that ends a sentence. */
function lastTerm(tail: string): string | null {
  if (!/^\s*(?:=|≈)/.test(tail)) return null
  return (
    tail
      .split(/=|≈/)
      .at(-1)
      ?.replace(/[.,;:\s]+$/, '')
      .trim() ?? null
  )
}

/** Every place `pattern` matches in `text`, with what follows it up to the next match (or a separator, or the end). */
function withTails(text: string, pattern: RegExp): { match: RegExpExecArray; tail: string }[] {
  const found = [...text.matchAll(new RegExp(pattern.source, 'g'))] as RegExpExecArray[]
  return found.map((match, i) => {
    const from = match.index + match[0].length
    const to = found[i + 1]?.index ?? text.length
    return { match, tail: text.slice(from, to).split(' ; ')[0] }
  })
}

// ---------- a normal distribution ----------

type IntervalClaim = { from: number | null; to: number | null; written: string }

function normalClaims(spec: NormalSpec, said: SaidAboutFigure): FigureClaim[] {
  const claims: IntervalClaim[] = []
  const add = (from: string | null, to: string | null, written: string | null) => {
    if (written && new RegExp(`^${PROB}$`).test(written)) claims.push({ from: from === null ? null : Number(from), to: to === null ? null : Number(to), written })
  }
  const variable = '[A-Za-z](?:_\\w+)?'
  for (const formula of said.formulas.map(plainMath)) {
    for (const { match, tail } of withTails(formula, new RegExp(`P ?\\( ?(${NUM}) ?<=? ?${variable} ?<=? ?(${NUM}) ?\\)`))) add(match[1], match[2], lastTerm(tail))
    for (const { match, tail } of withTails(formula, new RegExp(`P ?\\( ?${variable} ?<=? ?(${NUM}) ?\\)`))) add(null, match[1], lastTerm(tail))
    for (const { match, tail } of withTails(formula, new RegExp(`P ?\\( ?${variable} ?>=? ?(${NUM}) ?\\)`))) add(match[1], null, lastTerm(tail))
  }
  const inWords = new RegExp(
    `(?:from|between) (${NUM}) (?:to|and) (${NUM})(?: [a-z]+){0,3}? (?:is|equals|=|≈|holds|covers|contains)(?: about| approximately| roughly| exactly| nearly| close to)? (${PROB})(?![\\d.]*\\d)`,
    'gi',
  )
  for (const m of plainMath(said.prose).matchAll(inWords)) add(m[1], m[2], m[3])

  const start = figureDef(spec.type)!.initial(spec) as { mean: number; sd: number; from: number | null; to: number | null }
  const can = (control: NormalSpec['controls'][number]) => spec.controls.includes(control)
  const steps = (r: NormalSpec['mean'], moves: boolean) => {
    if (!moves) return [r.value]
    const count = Math.round((r.max - r.min) / r.step)
    return count > 400 ? [r.value] : Array.from({ length: count + 1 }, (_, i) => r.min + i * r.step)
  }
  const window = normalWindow(spec)
  const shown = (end: number | null) => end === null || (end >= window.from - 1e-9 && end <= window.to + 1e-9)
  const name = (c: IntervalClaim) => (c.from === null ? `P(X <= ${num(c.to!, 4)})` : c.to === null ? `P(X >= ${num(c.from, 4)})` : `P(${num(c.from, 4)} <= X <= ${num(c.to, 4)})`)
  const out: FigureClaim[] = []
  for (const c of claims) {
    if (c.from !== null && c.to !== null && c.from >= c.to) continue
    const opening = (c.from === null ? start.from === null : start.from !== null && same(c.from, start.from)) && (c.to === null ? start.to === null : start.to !== null && same(c.to, start.to))
    // About this figure: its opening interval, or one the student can shade on the axis it shows.
    if (!opening && !(can('interval') && shown(c.from) && shown(c.to))) continue
    const { value, decimals } = probability(c.written)
    const atStart = intervalProbability(start.mean, start.sd, c.from, c.to)
    let agrees = isRounded(value, decimals, atStart)
    // The figure as it opens says otherwise: perhaps the text speaks of the curve after the student has moved it.
    if (!agrees && opening)
      agrees = steps(spec.mean, can('mean')).some((mean) => steps(spec.sd, can('sd')).some((sd) => isRounded(value, decimals, intervalProbability(mean, sd, c.from, c.to))))
    if (agrees || opening) out.push({ what: name(c), said: c.written, computed: num(atStart, 4), verdict: agrees ? 'agrees' : 'contradicts' })
  }
  return out
}

// ---------- a search in a binary search tree ----------

const COUNTS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15 }

function bstClaims(spec: BstSpec, said: SaidAboutFigure): FigureClaim[] {
  const trees = [spec.keys, ...(spec.compare ? [spec.compare] : [])].map((keys) => buildBst(keys))
  const out: FigureClaim[] = []
  // One sentence that names one value searched for and one count of comparisons.
  for (const sentence of plainMath(said.prose).split(/(?<=[.!?])\s+/)) {
    const targets = [...sentence.matchAll(new RegExp(`\\b(?:search(?:es|ed|ing)?|look(?:s|ed|ing)?(?: up)?|find(?:s|ing)?) (?:for )?(${NUM})\\b`, 'gi'))].map((m) => Number(m[1]))
    const counts = [...sentence.matchAll(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen) comparisons?\b/gi)].map((m) => m[1])
    if (new Set(targets).size !== 1 || counts.length !== 1) continue
    const target = targets[0]
    const count = COUNTS[counts[0].toLowerCase()] ?? Number(counts[0])
    const computed = trees.map((tree) => searchBst(tree, target).path.length)
    const agrees = computed.includes(count)
    // About this figure: the search it opens with. Another value is counted only when it agrees.
    if (agrees || target === spec.target)
      out.push({
        what: `comparisons to search for ${target}`,
        said: String(count),
        computed: computed.length > 1 && computed[0] !== computed[1] ? `${computed[0]} (${computed[1]} with the second insertion order)` : String(computed[0]),
        verdict: agrees ? 'agrees' : 'contradicts',
      })
  }
  return out
}

// ---------- the gradient of a function of two variables ----------

function gradientClaims(spec: GradientSpec, said: SaidAboutFigure): FigureClaim[] {
  const surface = surfaceOf(spec.function)
  const opening = (x: number, y: number) => same(x, spec.point.x) && same(y, spec.point.y)
  const pair = new RegExp(`^\\( ?(${NUM}) ?, ?(${NUM}) ?\\)$`)
  const out: FigureClaim[] = []
  const at = `\\( ?(${NUM}) ?, ?(${NUM}) ?\\)`
  for (const formula of said.formulas.map(plainMath)) {
    for (const { match, tail } of withTails(formula, new RegExp(`∇ ?f ?${at}`))) {
      const last = lastTerm(tail)
      const written = last ? pair.exec(last) : null
      if (!written) continue
      const [x, y] = [Number(match[1]), Number(match[2])]
      const [gx, gy] = surface.gradient(x, y)
      const agrees = isRounded(Number(written[1]), decimalsOf(written[1]), gx) && isRounded(Number(written[2]), decimalsOf(written[2]), gy)
      if (agrees || opening(x, y))
        out.push({ what: `the gradient at (${num(x, 3)}, ${num(y, 3)})`, said: `(${written[1]}, ${written[2]})`, computed: `(${num(gx, 3)}, ${num(gy, 3)})`, verdict: agrees ? 'agrees' : 'contradicts' })
    }
    for (const { match, tail } of withTails(formula, new RegExp(`(?<![A-Za-z∇|] ?)f ?${at}`))) {
      const last = lastTerm(tail)
      if (!last || !new RegExp(`^${NUM}$`).test(last)) continue
      const [x, y] = [Number(match[1]), Number(match[2])]
      const value = surface.value(x, y)
      const agrees = isRounded(Number(last), decimalsOf(last), value)
      if (agrees || opening(x, y)) out.push({ what: `f at (${num(x, 3)}, ${num(y, 3)})`, said: last, computed: num(value, 3), verdict: agrees ? 'agrees' : 'contradicts' })
    }
  }
  return out
}

/** What the text says of a figure that the figure itself computes, each claim with whether the two agree. */
export function figureClaims(spec: FigureSpec, said: SaidAboutFigure): FigureClaim[] {
  // A catalog model computes nothing the text could repeat: its case is fixed and its sentences are its own.
  if (spec.type === 'atlas_3d') return []
  const claims = spec.type === 'normal_distribution' ? normalClaims(spec, said) : spec.type === 'bst_search' ? bstClaims(spec, said) : gradientClaims(spec, said)
  // The same thing said twice is one claim.
  const seen = new Set<string>()
  return claims.filter((c) => {
    const key = `${c.what}=${c.said}`
    return seen.has(key) ? false : (seen.add(key), true)
  })
}

/**
 * The numbers a figure opens with (its facts) that the text also states: a sign that the figure and the explanation
 * are about the same example. Numbers so small that any text holds them (0, 1, 2) are not counted either way.
 */
export function statedFacts(spec: FigureSpec, said: SaidAboutFigure): { name: string; value: number; stated: boolean }[] {
  const text = plainMath(`${said.prose}\n${said.formulas.join('\n')}`)
  const written = [...text.matchAll(new RegExp(`(?<![\\d.])${NUM}(?![\\d.]*\\d)`, 'g'))].map((m) => m[0])
  return figureDef(spec.type)!
    .facts(spec)
    .filter((fact) => !(Number.isInteger(fact.value) && Math.abs(fact.value) <= 2))
    .map((fact) => ({ ...fact, stated: written.some((w) => decimalsOf(w) >= Math.min(2, decimalsOf(String(fact.value))) && isRounded(Number(w), decimalsOf(w), fact.value)) }))
}
