import katex from 'katex'
import { en } from 'zod/locales'
import * as z from 'zod/mini'
import { INLINE_MATH } from '../lesson-render'

// Pieces every figure's specification is built from, and how a figure writes numbers.
//
// Specifications are checked with zod's small build (zod/mini): the same checks and the same messages as the full
// one the server uses elsewhere, at a quarter of the download for the browser of a student whose lesson has a figure.
z.config(en())

/** A short piece of text a figure shows; it may hold inline math ($...$). */
export const words = (max: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(max))

/** The fields every figure has (types.ts: FigureCommon), spread into each kind's strict schema. */
export const common = {
  v: z.literal(1),
  title: words(80),
  goal: words(200),
  look: z.optional(words(240)),
  pages: z.optional(z.array(z.int().check(z.minimum(1), z.maximum(5000))).check(z.maxLength(4))),
}

/** A finite number of a size a lesson could mean. (zod's numbers are never NaN or infinite.) */
export const real = (limit = 1e6) => z.number().check(z.minimum(-limit), z.maximum(limit))

/** A whole number from `min` to `max`. */
export const whole = (min: number, max: number) => z.int().check(z.minimum(min), z.maximum(max))

/** A parameter with the range the student may move it in. */
export const range = z.strictObject({
  value: real(),
  min: real(),
  max: real(),
  step: z.number().check(z.positive(), z.maximum(1e6)),
})
export type Range = z.infer<typeof range>

const onStep = (distance: number, step: number) => Math.abs(distance / step - Math.round(distance / step)) < 1e-6

/**
 * What is wrong with a range, in words, or null. Its value is inside it; min, max and the value are whole steps
 * apart, so a slider can show every one of them exactly; and it has no more steps than a slider can offer.
 */
export function rangeProblem(name: string, r: Range): string | null {
  if (r.min > r.max) return `${name}: min is above max`
  if (r.value < r.min || r.value > r.max) return `${name}: value ${r.value} is outside ${r.min} to ${r.max}`
  if ((r.max - r.min) / r.step > 2000) return `${name}: more than 2,000 steps between min and max`
  if (!onStep(r.max - r.min, r.step)) return `${name}: max is not a whole number of steps (${r.step}) above min`
  if (!onStep(r.value - r.min, r.step)) return `${name}: value ${r.value} is not a whole number of steps (${r.step}) above min`
  return null
}

const tidy = (n: number) => Math.round(n * 1e9) / 1e9

/** `value` brought inside the range, on one of its steps. Anything that isn't a finite number becomes the default. */
export function intoRange(r: Range, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return r.value
  const steps = Math.round((Math.min(r.max, Math.max(r.min, value)) - r.min) / r.step)
  return tidy(Math.min(r.max, r.min + steps * r.step))
}

/**
 * The fields a state from outside really has: its own, and nothing it inherits. Anything that isn't a plain object
 * (a list, a string, nothing at all) has none.
 */
export function fields(state: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null)
  if (state && typeof state === 'object' && !Array.isArray(state)) for (const key of Object.keys(state)) out[key] = (state as Record<string, unknown>)[key]
  return out
}

/** A finite number, or the fallback. */
export const numberOr = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

/** A whole number from `min` to `max`, or the fallback. */
export function wholeOr(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

/**
 * A number as a figure writes it: at most `digits` decimals, no trailing zeros, never "-0". With a plain hyphen for
 * the minus sign, so the same text reads the same in a description, a test and a prompt; the page draws a true minus.
 */
export function num(n: number, digits = 2): string {
  const rounded = Number(n.toFixed(digits))
  return Object.is(rounded, -0) || rounded === 0 ? '0' : String(rounded)
}

/** A list in words: "50", "50 and 30", "50, 30 and 70". */
export function listed(items: (string | number)[]): string {
  const all = items.map(String)
  return all.length <= 1 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`
}

const CONTROL = /[\u0000-\u001f\u007f]/

/**
 * What is wrong with a piece of text a figure would show, or null. A line break, a tab or another control character
 * has no place in a label, and is the mark of TeX read as a JSON escape ("\nu" as a line break and "u"), which would
 * be drawn as different math; and its formulas must be ones KaTeX can draw, with no dollar sign left open.
 */
export function textProblem(text: string): string | null {
  if (CONTROL.test(text)) return 'has a line break, a tab or another control character (in JSON, write a TeX backslash twice: "$\\\\nu$")'
  const bare = text.replace(/\\\$/g, '').replace(/\$\$/g, '')
  if ((bare.match(/\$/g)?.length ?? 0) % 2 === 1) return 'leaves a $ open'
  for (const part of text.split(INLINE_MATH)) {
    const tex =
      part.length > 4 && part.startsWith('$$') && part.endsWith('$$')
        ? part.slice(2, -2)
        : part.length > 2 && part.startsWith('$') && part.endsWith('$')
          ? part.slice(1, -1)
          : part.length > 4 && part.startsWith('\\(') && part.endsWith('\\)')
            ? part.slice(2, -2)
            : null
    if (tex === null) continue
    try {
      katex.renderToString(tex, { throwOnError: true, trust: false, strict: 'ignore' })
    } catch (err) {
      return `has a formula KaTeX can't draw ($${tex.slice(0, 60)}$): ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`
    }
  }
  return null
}

/** The first problem with any text in a specification, with where it is ("title: leaves a $ open"), or null. */
export function specTextProblem(value: unknown, path = ''): string | null {
  if (typeof value === 'string') {
    const problem = textProblem(value)
    return problem ? `${path || 'text'}: ${problem}` : null
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const problem = specTextProblem(value[i], `${path}[${i}]`)
      if (problem) return problem
    }
  } else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      const problem = specTextProblem(inner, path ? `${path}.${key}` : key)
      if (problem) return problem
    }
  }
  return null
}
