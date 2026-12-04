import * as z from 'zod/mini'
import { common, fields, intoRange, num, numberOr, range, rangeProblem, real, words } from './common'
import { decimalsOf, niceCeiling, niceStep } from './scale'
import type { FigureDef } from './types'

// The normal distribution, as a figure the student can move: its mean and standard deviation, and an interval whose
// probability is the area above it. Every number the page shows comes from the functions here.

const SQRT_2PI = Math.sqrt(2 * Math.PI)

/** The density of a normal distribution at x. A height, not a probability: it can be above 1. */
export function normalPdf(x: number, mean: number, sd: number): number {
  const z = (x - mean) / sd
  return Math.exp(-0.5 * z * z) / (sd * SQRT_2PI)
}

/**
 * The complementary error function. Its power series near zero, where it converges fast and loses nothing, and its
 * continued fraction beyond, where the series would lose digits to cancellation. Against the C library's erfc it is
 * within 1e-14 of the value, relative to the value, from 0 to 10 (tests/figure-normal.test.ts holds it to that).
 */
export function erfc(x: number): number {
  if (x < 0) return 2 - erfc(-x)
  if (x <= 1.5) {
    let sum = x
    let term = x
    for (let n = 1; n < 200; n++) {
      term *= (-x * x) / n
      const add = term / (2 * n + 1)
      sum += add
      if (Math.abs(add) < 1e-17 * Math.abs(sum)) break
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * sum
  }
  let tail = 0
  for (let n = 120; n >= 1; n--) tail = n / 2 / (x + tail)
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * (x + tail))
}

/** P(X <= x) for a normal distribution. */
export function normalCdf(x: number, mean: number, sd: number): number {
  return 0.5 * erfc(-(x - mean) / (sd * Math.SQRT2))
}

/** P(from <= X <= to); a null end is unbounded on that side. */
export function intervalProbability(mean: number, sd: number, from: number | null, to: number | null): number {
  const upper = to === null ? 1 : normalCdf(to, mean, sd)
  const lower = from === null ? 0 : normalCdf(from, mean, sd)
  return Math.max(0, upper - lower)
}

/** One symbol: a letter, perhaps under a bar, a hat or a tilde, perhaps with a short subscript; with or without its dollars. */
const VARIABLE = /^(\$?)((?:[A-Za-z]|\\(?:bar|hat|tilde)\{[A-Za-z]\})(?:_(?:[A-Za-z0-9]|\{[A-Za-z0-9]{1,3}\}))?)\1$/

/** The random variable's symbol in TeX, without dollars. */
export const normalVariable = (spec: { variable?: string }) => VARIABLE.exec(spec.variable ?? '')?.[2] ?? 'X'

export const normalSchema = z.strictObject({
  type: z.literal('normal_distribution'),
  ...common,
  mean: range,
  sd: range,
  /** The interval whose probability is shaded; a null end is unbounded on that side. */
  interval: z.optional(z.strictObject({ from: z.nullable(real()), to: z.nullable(real()) })),
  /** What the student may move. Empty: a still figure. */
  controls: z.array(z.enum(['mean', 'sd', 'interval'])).check(z.maxLength(3)),
  /**
   * The random variable as the lesson writes it: one symbol, as text or as a formula ("Z", "$\\bar{X}$", "$X_1$").
   * "X" unless given.
   */
  variable: z.optional(z.string().check(z.regex(VARIABLE, 'one symbol, such as "X", "Z", "$\\bar{X}$" or "$X_1$"'))),
  /** What the horizontal axis measures, with its unit: "Height (cm)". */
  axis: z.optional(words(40)),
})
export type NormalSpec = z.infer<typeof normalSchema>
export type NormalState = { mean: number; sd: number; from: number | null; to: number | null }

const tidy = (n: number) => Math.round(n * 1e9) / 1e9

const can = (spec: NormalSpec, control: NormalSpec['controls'][number]) => spec.controls.includes(control)

/** Whether the figure shades an interval at all. */
export const shadesInterval = (spec: NormalSpec) => spec.interval !== undefined || can(spec, 'interval')

/**
 * The stretch of the x axis the figure shows, fixed for the figure's whole life: axes that stay still are what lets
 * the student see the curve slide when the mean changes and widen when the standard deviation does.
 */
export function normalWindow(spec: NormalSpec): { from: number; to: number } {
  const centre = spec.mean.value
  const reach = can(spec, 'mean') ? Math.max(centre - spec.mean.min, spec.mean.max - centre) : 0
  const widest = can(spec, 'sd') ? spec.sd.max : spec.sd.value
  let half = Math.max(3.5 * spec.sd.value, reach + 2 * spec.sd.value, 2.2 * widest)
  for (const end of [spec.interval?.from, spec.interval?.to])
    if (typeof end === 'number') half = Math.max(half, Math.abs(end - centre) * 1.1)
  return { from: centre - half, to: centre + half }
}

/** The step an interval's ends move by when dragged: a round number, about a hundredth of what the figure shows. */
export function intervalStep(spec: NormalSpec): number {
  const w = normalWindow(spec)
  return niceStep(w.to - w.from, 110)
}

/**
 * How many decimals an interval's ends are kept and written to: enough for a dragged end, and for an end set a whole
 * number of standard deviations from the mean. The figure computes with exactly the numbers it shows.
 */
export function intervalDecimals(spec: NormalSpec): number {
  return Math.min(4, Math.max(decimalsOf(intervalStep(spec)), decimalsOf(spec.mean.step), decimalsOf(spec.sd.step), decimalsOf(spec.mean.min), decimalsOf(spec.sd.min)))
}

/**
 * The top of the density axis. It is set for the narrowest curve the student can make (down to half the opening
 * spread) and then stays put, so a wider curve is seen to come down and a narrower one to rise: the area under it
 * never changes. Only a curve narrower than that makes the axis grow, since it would leave the frame.
 */
export function normalCeiling(spec: NormalSpec, state: NormalState): number {
  const narrowest = can(spec, 'sd') ? Math.max(spec.sd.min, 0.5 * spec.sd.value) : spec.sd.value
  return niceCeiling(1.12 * normalPdf(0, 0, Math.min(state.sd, narrowest)))
}

/**
 * The interval that reaches `k` standard deviations either side of the mean, as the figure stands; null when the
 * figure doesn't show that far, or the ends can't be written exactly.
 */
export function withinSds(spec: NormalSpec, state: NormalState, k: number): { from: number; to: number } | null {
  const w = normalWindow(spec)
  const from = state.mean - k * state.sd
  const to = state.mean + k * state.sd
  const exact = (n: number) => Math.abs(n - Number(n.toFixed(intervalDecimals(spec)))) < 1e-9
  return from >= w.from - 1e-9 && to <= w.to + 1e-9 && exact(from) && exact(to) ? { from: tidy(from), to: tidy(to) } : null
}

/**
 * A probability as the figure writes it, to four decimals. One that would round to 0 or to 1 without being it is
 * written as below 0.0001 or above 0.9999: a rounded "0" would say an event can't happen.
 */
export function shownProbability(p: number): { sign: '=' | '<' | '>'; value: string } {
  if (p > 0 && p < 0.00005) return { sign: '<', value: '0.0001' }
  if (p < 1 && p >= 0.99995) return { sign: '>', value: '0.9999' }
  return { sign: '=', value: p <= 0 ? '0' : p >= 1 ? '1' : p.toFixed(4) }
}

function initial(spec: NormalSpec): NormalState {
  const mean = spec.mean.value
  const sd = spec.sd.value
  if (spec.interval) return { mean, sd, from: spec.interval.from, to: spec.interval.to }
  return can(spec, 'interval') ? { mean, sd, from: tidy(mean - sd), to: tidy(mean + sd) } : { mean, sd, from: null, to: null }
}

function clamp(spec: NormalSpec, state: unknown): NormalState {
  const given = fields(state)
  const start = initial(spec)
  const mean = can(spec, 'mean') ? intoRange(spec.mean, given.mean) : start.mean
  const sd = can(spec, 'sd') ? intoRange(spec.sd, given.sd) : start.sd
  if (!can(spec, 'interval')) return { mean, sd, from: start.from, to: start.to }
  const w = normalWindow(spec)
  const decimals = intervalDecimals(spec)
  // An end that opens unbounded stays unbounded; one that opens at a value stays inside what the figure shows, and
  // is kept to the decimals it is written with.
  const end = (value: unknown, fallback: number | null) => {
    if (fallback === null) return null
    const inside = Math.min(w.to, Math.max(w.from, numberOr(value, fallback)))
    return Number(inside.toFixed(decimals)) + 0
  }
  let from = end(given.from, start.from)
  let to = end(given.to, start.to)
  if (from !== null && to !== null && from > to) [from, to] = [to, from]
  return { mean, sd, from, to }
}

/**
 * A height of the density as the figure writes it: three decimals, or three significant digits when the curve is so
 * wide that three decimals would leave fewer (0.0499 for a standard deviation of 8, not 0.05).
 */
export function shownDensity(value: number): string {
  const digits = value > 0 && value < 0.1 ? Math.min(8, Math.ceil(-Math.log10(value)) + 2) : 3
  return num(value, digits)
}

/** The shaded stretch in words: "from -1 to 1", "everything up to 1.5". */
function stretch(spec: NormalSpec, state: NormalState): string {
  const d = intervalDecimals(spec)
  if (state.from === null && state.to === null) return 'the whole axis'
  if (state.from === null) return `everything up to ${num(state.to!, d)}`
  if (state.to === null) return `everything from ${num(state.from, d)} on`
  return `from ${num(state.from, d)} to ${num(state.to, d)}`
}

function describe(spec: NormalSpec, state: NormalState): string {
  const start = initial(spec)
  const moved = state.mean !== start.mean || state.sd !== start.sd
  const peak = normalPdf(state.mean, state.mean, state.sd)
  const m = (n: number) => num(n, decimalsOf(spec.mean.step))
  const s = (n: number) => num(n, decimalsOf(spec.sd.step))
  const parts = [
    `A normal distribution with mean ${m(state.mean)} and standard deviation ${s(state.sd)}${
      moved ? ` (it opened with mean ${m(start.mean)} and standard deviation ${s(start.sd)})` : ''
    }.`,
    `The density curve peaks at ${m(state.mean)}, where it is ${shownDensity(peak)} high.`,
  ]
  if (peak > 1) parts.push('That is above 1: a density is a height, not a probability; probabilities are areas under the curve.')
  if (shadesInterval(spec)) {
    const p = shownProbability(intervalProbability(state.mean, state.sd, state.from, state.to))
    const said = p.sign === '=' ? p.value : `${p.sign === '<' ? 'below' : 'above'} ${p.value}`
    parts.push(`The shaded area covers ${stretch(spec, state)}: probability ${said}.`)
  }
  return parts.join(' ')
}

export const normalDistribution: FigureDef<NormalSpec, NormalState> = {
  type: 'normal_distribution',
  schema: normalSchema,
  check(spec) {
    const problem = rangeProblem('mean', spec.mean) ?? rangeProblem('sd', spec.sd)
    if (problem) return problem
    if (!(spec.sd.min > 0)) return 'sd: a standard deviation is above 0, so its min must be too'
    if (new Set(spec.controls).size !== spec.controls.length) return 'controls: the same control twice'
    const { from, to } = spec.interval ?? { from: null, to: null }
    if (from !== null && to !== null && !(from < to)) return 'interval: from must be below to'
    // The curve has to be wide enough to read in the stretch of axis the ranges and the interval call for.
    const w = normalWindow(spec)
    if ((w.to - w.from) / spec.sd.value > 60) return 'the mean range or the interval reaches so far that the curve would be a sliver: bring them closer to the mean, or widen sd'
    if ((w.to - w.from) / spec.sd.min > 150) return 'sd: its min is so small beside the rest that the curve would be a spike: raise it'
    return null
  },
  initial,
  clamp,
  describe,
  facts(spec) {
    const start = initial(spec)
    return [
      { name: 'mean', value: start.mean },
      { name: 'standard deviation', value: start.sd },
      ...(start.from !== null ? [{ name: 'interval from', value: start.from }] : []),
      ...(start.to !== null ? [{ name: 'interval to', value: start.to }] : []),
      ...(shadesInterval(spec) ? [{ name: 'probability of the shaded interval', value: intervalProbability(start.mean, start.sd, start.from, start.to) }] : []),
    ]
  },
  when: 'a normal distribution: the student moves its mean, its standard deviation and the ends of a shaded interval, and sees the curve and the interval’s probability change',
  guide: `normal_distribution: the density curve of a normal distribution, with the probability of an interval shaded as an area.
{"type":"normal_distribution","v":1,"title":"...","goal":"...","look":"...","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"interval":{"from":-1,"to":1},"controls":["mean","sd","interval"]}
- mean and sd: the value the figure opens with, and the range and step the student may move it in. Use the lesson's own numbers. min, max and value are whole steps apart; sd.min is above 0.
- interval (optional): the stretch whose probability is shaded; null for an end that is unbounded. Leave it out when the lesson is not about a probability.
- controls: which of "mean", "sd", "interval" the student may move; [] for a still figure.
- variable (optional): the random variable as the lesson writes it, one symbol ("Z", "$\\\\bar{X}$"); "X" unless given. axis (optional): what the horizontal axis measures, with its unit ("Height (cm)").
- Text fields may hold inline math between dollar signs. This is JSON: write every TeX backslash twice ("$\\\\sigma$").
- The figure computes the curve, the shaded area and its probability: never write those numbers into the specification.`,
}
