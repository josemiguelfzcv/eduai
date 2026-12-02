import * as z from 'zod/mini'
import { common, fields, num, numberOr, real } from './common'
import { decimalsOf, ticks } from './scale'
import type { FigureDef } from './types'

// The gradient of a function of two variables, as a figure: its level curves, a point the student moves, and the
// gradient at that point. The function is one of a few families written out here, each with its gradient worked out
// by hand; the curves, the arrow and every number shown come from those same two functions, so the picture can't
// say one thing and the formula another. The same function drawn as a surface in three dimensions (lib/figures/surface3d)
// reads the same two functions: the two views share the point, the curves and the arrow, and only how they are seen differs.

export type Surface = {
  /** f(x, y). */
  value(x: number, y: number): number
  /** (df/dx, df/dy), as worked out by hand for this family; never estimated from differences. */
  gradient(x: number, y: number): [number, number]
  /** f(x, y) as a formula, in TeX. */
  tex: string
  /** Each component of the gradient as a formula, in TeX. */
  gradientTex: [string, string]
}

/** A number as TeX writes it: up to three decimals, no trailing zeros. */
const t = (n: number) => num(n, 3)

/**
 * A sum of terms as TeX: "x^2 - 0.5xy + 3". A coefficient of 1 is left unwritten before a symbol, a term with
 * coefficient 0 is left out, and a sum with no terms left is 0.
 */
export function sumTex(terms: [number, string][]): string {
  let out = ''
  for (const [coefficient, symbol] of terms) {
    if (Math.abs(coefficient) < 1e-12) continue
    const size = Math.abs(coefficient)
    const body = symbol ? `${Math.abs(size - 1) < 1e-12 ? '' : t(size)}${symbol}` : t(size)
    out += out ? ` ${coefficient < 0 ? '-' : '+'} ${body}` : `${coefficient < 0 ? '-' : ''}${body}`
  }
  return out || '0'
}

/** A number that multiplies what follows it: nothing for 1, a bare minus for -1. */
const times = (n: number) => (Math.abs(n - 1) < 1e-12 ? '' : Math.abs(n + 1) < 1e-12 ? '-' : t(n))

/** "x", or "(x - 1.5)" when the centre is not at 0: a variable measured from a centre. */
const from = (symbol: string, centre: number) => (Math.abs(centre) < 1e-12 ? symbol : `(${symbol} ${centre < 0 ? '+' : '-'} ${t(Math.abs(centre))})`)

const coefficient = real(10)

const quadratic = z.strictObject({
  /** f = a x^2 + b y^2 + c xy + d x + e y: bowls, saddles, valleys and planes. */
  kind: z.literal('quadratic'),
  a: coefficient,
  b: coefficient,
  c: z.optional(coefficient),
  d: z.optional(coefficient),
  e: z.optional(coefficient),
})
const hill = z.strictObject({
  /** f = height * exp(-((x - cx)^2 + (y - cy)^2) / (2 width^2)): one hill, or one hollow when the height is negative. */
  kind: z.literal('hill'),
  height: coefficient,
  width: z.number().check(z.minimum(0.3), z.maximum(10)),
  cx: z.optional(real(20)),
  cy: z.optional(real(20)),
})
const waves = z.strictObject({
  /** f = amplitude * sin(kx x) * cos(ky y): hills and hollows side by side, with saddles between them. */
  kind: z.literal('waves'),
  amplitude: z.optional(coefficient),
  kx: z.optional(z.number().check(z.minimum(0.25), z.maximum(3))),
  ky: z.optional(z.number().check(z.minimum(0.25), z.maximum(3))),
})
const fn = z.discriminatedUnion('kind', [quadratic, hill, waves])
export type SurfaceSpec = z.infer<typeof fn>

/** The function a specification names, with its gradient and both as formulas. */
export function surfaceOf(s: SurfaceSpec): Surface {
  if (s.kind === 'quadratic') {
    const { a, b } = s
    const c = s.c ?? 0
    const d = s.d ?? 0
    const e = s.e ?? 0
    return {
      value: (x, y) => a * x * x + b * y * y + c * x * y + d * x + e * y,
      gradient: (x, y) => [2 * a * x + c * y + d, 2 * b * y + c * x + e],
      tex: sumTex([
        [a, 'x^2'],
        [b, 'y^2'],
        [c, 'xy'],
        [d, 'x'],
        [e, 'y'],
      ]),
      gradientTex: [
        sumTex([
          [2 * a, 'x'],
          [c, 'y'],
          [d, ''],
        ]),
        sumTex([
          [c, 'x'],
          [2 * b, 'y'],
          [e, ''],
        ]),
      ],
    }
  }
  if (s.kind === 'hill') {
    const { height, width } = s
    const cx = s.cx ?? 0
    const cy = s.cy ?? 0
    const w2 = width * width
    const value = (x: number, y: number) => height * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * w2))
    const squared = (symbol: string, centre: number) => (Math.abs(centre) < 1e-12 ? `${symbol}^2` : `${from(symbol, centre)}^2`)
    const tex = `${times(height)}e^{-\\frac{${squared('x', cx)} + ${squared('y', cy)}}{${t(2 * w2)}}}`
    // Each component is f times minus the distance from the centre over the width squared.
    const part = (symbol: string, centre: number) => (Math.abs(w2 - 1) < 1e-12 ? `-${from(symbol, centre)}\\,f` : `-\\frac{${from(symbol, centre).replace(/^\((.*)\)$/, '$1')}}{${t(w2)}}\\,f`)
    return {
      value,
      gradient: (x, y) => {
        const f = value(x, y)
        return [(-(x - cx) / w2) * f, (-(y - cy) / w2) * f]
      },
      tex,
      gradientTex: [part('x', cx), part('y', cy)],
    }
  }
  const amplitude = s.amplitude ?? 1
  const kx = s.kx ?? 1
  const ky = s.ky ?? 1
  const inside = (k: number, symbol: string) => (Math.abs(k - 1) < 1e-12 ? symbol : `${t(k)}${symbol}`)
  const sx = inside(kx, 'x')
  const sy = inside(ky, 'y')
  // A function of more than a single letter takes brackets: sin(2x), but sin x.
  const of = (name: string, arg: string) => (arg.length > 1 ? `\\${name}(${arg})` : `\\${name} ${arg}`)
  return {
    value: (x, y) => amplitude * Math.sin(kx * x) * Math.cos(ky * y),
    gradient: (x, y) => [amplitude * kx * Math.cos(kx * x) * Math.cos(ky * y), -amplitude * ky * Math.sin(kx * x) * Math.sin(ky * y)],
    tex: `${times(amplitude)}${of('sin', sx)}\\,${of('cos', sy)}`,
    gradientTex: [`${times(amplitude * kx)}${of('cos', sx)}\\,${of('cos', sy)}`, `${times(-amplitude * ky)}${of('sin', sx)}\\,${of('sin', sy)}`],
  }
}

const pair = z.tuple([real(50), real(50)])

export const gradientSchema = z.strictObject({
  type: z.literal('gradient_field'),
  ...common,
  function: fn,
  /** The part of the plane shown: x from view.x[0] to view.x[1], and the same for y. */
  view: z.strictObject({ x: pair, y: pair }),
  /** Where the point opens. */
  point: z.strictObject({ x: real(50), y: real(50) }),
  /**
   * What is drawn when the figure opens: the level curves (yes unless said otherwise), the field of arrows (no unless
   * said), the function as a surface in three dimensions instead of from above (no unless said), and on that surface
   * the level plane through the point (no unless said).
   */
  show: z.optional(
    z.strictObject({ curves: z.optional(z.boolean()), field: z.optional(z.boolean()), surface: z.optional(z.boolean()), plane: z.optional(z.boolean()) }),
  ),
  /** What the student may do: move the point, and switch the level curves or the field of arrows on and off. */
  controls: z.array(z.enum(['point', 'curves', 'field'])).check(z.maxLength(3)),
})
export type GradientSpec = z.infer<typeof gradientSchema>
export type GradientState = {
  x: number
  y: number
  curves: boolean
  field: boolean
  /** Drawn as a surface in three dimensions rather than from above. The student may always switch: it changes how the function is seen, never what is shown. */
  surface: boolean
  /** On the surface, the level plane through the point. */
  plane: boolean
  /** How the surface is seen: turned by `az` around the vertical, from `el` above the plane (radians). */
  az: number
  el: number
}

/** Where the surface's view opens: turned a little, seen from about thirty degrees above the plane. */
export const VIEW_START = { az: -0.62, el: 0.52 } as const
/** How far the view tilts: never level with the plane, never straight down on it. */
export const TILT: readonly [number, number] = [0.18, 1.35]

const can = (spec: GradientSpec, control: GradientSpec['controls'][number]) => spec.controls.includes(control)
const span = (spec: GradientSpec) => ({ x: spec.view.x[1] - spec.view.x[0], y: spec.view.y[1] - spec.view.y[0] })

/**
 * How many decimals the point's coordinates are kept and written to: enough to move in steps of about a fortieth
 * of what is shown, and as many as the opening point is written with.
 */
export function pointDecimals(spec: GradientSpec): number {
  const s = span(spec)
  const coarse = Math.max(0, -Math.floor(Math.log10(Math.max(s.x, s.y) / 40)))
  return Math.min(3, Math.max(coarse, decimalsOf(spec.point.x), decimalsOf(spec.point.y)))
}

/** The step the point moves by: one unit of its last decimal. Every position it can take is a multiple of this. */
export const pointStep = (spec: GradientSpec) => 10 ** -pointDecimals(spec)

/** The stretch of an axis the point can reach: the view, brought in to the nearest positions the point can take. */
export function pointRange(spec: GradientSpec, axis: 'x' | 'y'): [number, number] {
  const step = pointStep(spec)
  const tidy = (n: number) => Number(n.toFixed(pointDecimals(spec))) + 0
  return [tidy(Math.ceil(spec.view[axis][0] / step - 1e-9) * step), tidy(Math.floor(spec.view[axis][1] / step + 1e-9) * step)]
}

/** Below this the ground is flat for the figure's purposes: no arrow is drawn, and the point is called a critical point. */
export const FLAT = 1e-9

/** The gradient at a point, with its length. */
export function gradientAt(surface: Surface, x: number, y: number) {
  const [gx, gy] = surface.gradient(x, y)
  return { gx, gy, length: Math.hypot(gx, gy) }
}

/** The lowest and highest values of f over what is shown, and the steepest it gets there, from a grid of samples. */
export function surfaceStats(surface: Surface, view: GradientSpec['view'], n = 48) {
  let low = Infinity
  let high = -Infinity
  let steepest = 0
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const x = view.x[0] + ((view.x[1] - view.x[0]) * i) / n
      const y = view.y[0] + ((view.y[1] - view.y[0]) * j) / n
      const v = surface.value(x, y)
      if (v < low) low = v
      if (v > high) high = v
      steepest = Math.max(steepest, gradientAt(surface, x, y).length)
    }
  return { low, high, steepest }
}

/**
 * How long the gradient's arrow is drawn, in units of the plane, for each unit of the gradient's length. A round
 * factor (1, a half, a quarter, a fifth, a tenth ...): the largest for which the longest arrow in view is at most
 * half the view's shorter side. At a factor of 1 the arrow's two components can be read straight off the axes.
 */
export function arrowScale(steepest: number, view: GradientSpec['view']): number {
  const room = 0.5 * Math.min(view.x[1] - view.x[0], view.y[1] - view.y[0])
  for (let power = 7; power >= -9; power--)
    for (const digit of [1, 0.5, 0.25, 0.2]) {
      const scale = Number((digit * 10 ** power).toPrecision(3))
      if (scale * steepest <= room) return scale
    }
  return 1e-10
}

/** An arrow's scale in words: "at its true length", "at a quarter of its length". */
export function arrowScaleWords(scale: number): string {
  if (scale === 1) return 'at its true length'
  const named: Record<string, string> = { '0.5': 'half', '0.25': 'a quarter', '0.2': 'a fifth', '0.1': 'a tenth' }
  if (named[String(scale)]) return `at ${named[String(scale)]} of its length`
  return scale > 1 ? `at ${num(scale, 3)} times its length` : `at ${num(scale, 9)} of its length`
}

/** The heights whose level curves are drawn: round values, evenly spaced, strictly between the lowest and the highest. */
export function levelValues(low: number, high: number, count = 9): number[] {
  if (!(high - low > 1e-9)) return []
  const edge = (high - low) * 1e-6
  return ticks(low, high, count).filter((v) => v > low + edge && v < high - edge)
}

export type Segment = [number, number, number, number]

/**
 * The level curve f = level over what is shown, as short straight pieces (marching squares on a grid of `n` cells
 * along the wider side). Every end of a piece lies on an edge of a grid cell, where f is found by linear
 * interpolation; a cell crossed twice (a saddle) is joined the way the value at its centre says.
 */
export function levelCurve(surface: Surface, view: GradientSpec['view'], level: number, n = 64): Segment[] {
  const width = view.x[1] - view.x[0]
  const height = view.y[1] - view.y[0]
  const size = Math.max(width, height) / n
  const nx = Math.max(2, Math.round(width / size))
  const ny = Math.max(2, Math.round(height / size))
  const dx = width / nx
  const dy = height / ny
  const values: number[][] = []
  for (let i = 0; i <= nx; i++) {
    values.push([])
    for (let j = 0; j <= ny; j++) values[i].push(surface.value(view.x[0] + i * dx, view.y[0] + j * dy))
  }
  const cut = (x1: number, y1: number, v1: number, x2: number, y2: number, v2: number): [number, number] => {
    const s = (level - v1) / (v2 - v1)
    return [x1 + s * (x2 - x1), y1 + s * (y2 - y1)]
  }
  const out: Segment[] = []
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x0 = view.x[0] + i * dx
      const y0 = view.y[0] + j * dy
      const x1 = x0 + dx
      const y1 = y0 + dy
      const c0 = values[i][j]
      const c1 = values[i + 1][j]
      const c2 = values[i + 1][j + 1]
      const c3 = values[i][j + 1]
      const below = [c0 < level, c1 < level, c2 < level, c3 < level]
      const crossings: ([number, number] | null)[] = [
        below[0] !== below[1] ? cut(x0, y0, c0, x1, y0, c1) : null,
        below[1] !== below[2] ? cut(x1, y0, c1, x1, y1, c2) : null,
        below[2] !== below[3] ? cut(x1, y1, c2, x0, y1, c3) : null,
        below[3] !== below[0] ? cut(x0, y1, c3, x0, y0, c0) : null,
      ]
      const found = crossings.filter((p): p is [number, number] => p !== null)
      if (found.length === 2) out.push([...found[0], ...found[1]])
      else if (found.length === 4) {
        // Two opposite corners are below and two above. If the centre sides with the first corner, that corner and
        // its opposite are joined through the middle, and the curve cuts off each of the other two.
        const centre = surface.value(x0 + dx / 2, y0 + dy / 2) < level
        const [bottom, right, top, left] = found
        if (centre === below[0]) out.push([...bottom, ...right], [...top, ...left])
        else out.push([...bottom, ...left], [...right, ...top])
      }
    }
  return out
}

function shown(spec: GradientSpec) {
  return { curves: spec.show?.curves ?? true, field: spec.show?.field ?? false, surface: spec.show?.surface ?? false, plane: spec.show?.plane ?? false }
}

function initial(spec: GradientSpec): GradientState {
  return { x: spec.point.x, y: spec.point.y, ...shown(spec), ...VIEW_START }
}

function clamp(spec: GradientSpec, state: unknown): GradientState {
  const given = fields(state)
  const start = initial(spec)
  const decimals = pointDecimals(spec)
  const inside = (value: unknown, [low, high]: readonly [number, number], fallback: number) =>
    Number(Math.min(high, Math.max(low, numberOr(value, fallback))).toFixed(decimals)) + 0
  return {
    x: can(spec, 'point') ? inside(given.x, pointRange(spec, 'x'), start.x) : start.x,
    y: can(spec, 'point') ? inside(given.y, pointRange(spec, 'y'), start.y) : start.y,
    curves: can(spec, 'curves') && typeof given.curves === 'boolean' ? given.curves : start.curves,
    field: can(spec, 'field') && typeof given.field === 'boolean' ? given.field : start.field,
    surface: typeof given.surface === 'boolean' ? given.surface : start.surface,
    plane: typeof given.plane === 'boolean' ? given.plane : start.plane,
    az: turned(numberOr(given.az, start.az)),
    el: Number(Math.min(TILT[1], Math.max(TILT[0], numberOr(given.el, start.el))).toFixed(3)),
  }
}

/** An angle brought back between half a turn one way and half a turn the other. */
const turned = (angle: number) => Number(Math.atan2(Math.sin(angle), Math.cos(angle)).toFixed(3)) + 0

/** Which way a direction points, in words a reader can check against the picture. */
function heading(gx: number, gy: number): string {
  const eps = 1e-9 * Math.max(1, Math.abs(gx), Math.abs(gy))
  const horizontal = gx > eps ? 'right' : gx < -eps ? 'left' : ''
  const vertical = gy > eps ? 'up' : gy < -eps ? 'down' : ''
  return horizontal && vertical ? `${vertical} and to the ${horizontal}` : vertical ? `straight ${vertical}` : `straight to the ${horizontal}`
}

function describe(spec: GradientSpec, state: GradientState): string {
  const surface = surfaceOf(spec.function)
  const d = pointDecimals(spec)
  const at = `(${num(state.x, d)}, ${num(state.y, d)})`
  const { gx, gy, length } = gradientAt(surface, state.x, state.y)
  const parts = [
    `The function f(x, y) = ${plain(surface.tex)}, shown for x from ${num(spec.view.x[0])} to ${num(spec.view.x[1])} and y from ${num(spec.view.y[0])} to ${num(spec.view.y[1])}${
      state.curves ? ', with its level curves' : ''
    }${state.field ? `${state.curves ? ' and' : ', with'} its gradient drawn as a field of arrows` : ''}.`,
  ]
  if (state.surface) parts.push('It is drawn as a surface standing over the (x, y) plane, with that plane drawn below it.')
  parts.push(`The point is at ${at}, where f = ${num(surface.value(state.x, state.y), 3)}.`)
  if (length < FLAT) parts.push(`The gradient there is (0, 0): the surface is flat at that point, a critical point, and no direction is uphill.`)
  else
    parts.push(
      `The gradient there is (${num(gx, 3)}, ${num(gy, 3)}), of length ${num(length, 3)}: it points ${heading(gx, gy)}, the direction in which f increases fastest, at right angles to the level curve through the point.${
        state.surface ? ' The arrow lies in the (x, y) plane: the gradient is a direction to move in that plane and has no height of its own.' : ''
      }`,
    )
  if (state.surface && state.plane)
    parts.push(`A level plane at height ${num(surface.value(state.x, state.y), 3)} cuts the surface along the level curve through the point.`)
  return parts.join(' ')
}

/** A formula in TeX as plain text, for a description: fractions and exponents written on one line. */
export function plain(tex: string): string {
  return tex
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/e\^\{([^{}]*)\}/g, 'exp($1)')
    .replace(/\^2/g, '²')
    .replace(/\\(sin|cos)\s*/g, '$1 ')
    .replace(/(sin|cos) \(/g, '$1(')
    .replace(/\\,/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export const gradientField: FigureDef<GradientSpec, GradientState> = {
  type: 'gradient_field',
  schema: gradientSchema,
  check(spec) {
    const s = span(spec)
    if (!(s.x > 0) || !(s.y > 0)) return 'view: each range goes from its lower end to its higher end'
    if (s.x / s.y > 2 || s.y / s.x > 2) return 'view: one side is more than twice the other, and the two axes share one scale: make it closer to a square'
    const { x, y } = spec.point
    if (x < spec.view.x[0] || x > spec.view.x[1] || y < spec.view.y[0] || y > spec.view.y[1]) return 'point: it is outside the view'
    if (decimalsOf(x) > 3 || decimalsOf(y) > 3) return 'point: at most three decimals'
    if (Math.max(s.x, s.y) / pointStep(spec) > 2000) return 'point: too many decimals for a view this wide: round it'
    if (new Set(spec.controls).size !== spec.controls.length) return 'controls: the same control twice'
    const f = spec.function
    if (f.kind === 'quadratic' && ![f.a, f.b, f.c ?? 0, f.d ?? 0, f.e ?? 0].some((v) => Math.abs(v) > 1e-9)) return 'function: every coefficient is 0, so there is nothing to draw'
    if (f.kind === 'hill' && Math.abs(f.height) < 1e-9) return 'function: a hill of height 0 is flat'
    if (f.kind === 'waves' && Math.abs(f.amplitude ?? 1) < 1e-9) return 'function: waves of amplitude 0 are flat'
    const stats = surfaceStats(surfaceOf(f), spec.view)
    if (!(stats.high - stats.low > 1e-6) || !(stats.steepest > 1e-6)) return 'the function is flat over the whole view, so there is no gradient to show: widen the view or change the function'
    if (stats.high - stats.low > 1e6) return 'the function changes by more than a million over the view: use smaller coefficients or a smaller view'
    return null
  },
  initial,
  clamp,
  describe,
  facts(spec) {
    const surface = surfaceOf(spec.function)
    const { x, y } = spec.point
    const { gx, gy, length } = gradientAt(surface, x, y)
    return [
      { name: 'x of the point', value: x },
      { name: 'y of the point', value: y },
      { name: 'f at the point', value: surface.value(x, y) },
      { name: 'x component of the gradient', value: gx },
      { name: 'y component of the gradient', value: gy },
      { name: 'length of the gradient', value: length },
    ]
  },
  when: 'the gradient of a function of two variables: the student moves a point over its level curves, or over its surface in three dimensions, and sees which way the gradient points there, how long it is, and how it crosses the level curve',
  guide: `gradient_field: the level curves of f(x, y), a point the student moves, and the gradient at that point as an arrow.
{"type":"gradient_field","v":1,"title":"...","goal":"...","look":"...","function":{"kind":"quadratic","a":1,"b":1},"view":{"x":[-3,3],"y":[-3,3]},"point":{"x":1,"y":0.5},"show":{"curves":true,"field":false},"controls":["point","curves","field"]}
- function: one of
  {"kind":"quadratic","a":..,"b":..,"c":..,"d":..,"e":..} for f = a x^2 + b y^2 + c xy + d x + e y (c, d, e are optional; a bowl, a saddle when a and b have opposite signs, a plane when a = b = c = 0);
  {"kind":"hill","height":..,"width":..,"cx":..,"cy":..} for one hill (a hollow when height is negative) centred at (cx, cy);
  {"kind":"waves","amplitude":..,"kx":..,"ky":..} for f = amplitude sin(kx x) cos(ky y).
  Use the lesson's own function when it is one of these; otherwise pick the simplest one that shows the idea and say in the text that it is Lyceo's example.
- view: the part of the plane shown; the two axes share one scale, so keep it near a square. point: where the point opens, inside the view.
- show (optional): whether the level curves and the field of arrows are drawn at the start. "surface": true opens it as a surface in three dimensions instead of from above, and "plane": true adds the level plane through the point; the student can switch between the two views either way. controls: any of "point", "curves", "field"; [] for a still figure.
- The figure computes f, the gradient and the level curves from the function: never write those numbers into the specification.`,
}
