// Plain geometry for the Tree of Knowledge: points, cubic curves, a seeded random generator, and the outlines the
// renderer draws a limb with. No React, no DOM: the layout and the tests use the same functions as the page.

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; width: number; height: number }
/** A cubic Bézier curve: start, two controls, end. */
export type Cubic = readonly [Point, Point, Point, Point]

export const PHI = 0.6180339887498949

export const frac = (x: number) => x - Math.floor(x)
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k })
export const length = (a: Point) => Math.hypot(a.x, a.y)
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const normalize = (a: Point): Point => {
  const l = length(a)
  return l === 0 ? { x: 0, y: -1 } : { x: a.x / l, y: a.y / l }
}

/**
 * A heading is a direction in the picture: 0 points straight up, positive turns to the right (clockwise on screen,
 * where y grows downward).
 */
export const fromHeading = (h: number): Point => ({ x: Math.sin(h), y: -Math.cos(h) })
export const headingOf = (v: Point) => Math.atan2(v.x, -v.y)

/** A stable 32-bit hash of a string (FNV-1a): the seed of a node's organic variation. */
export function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** A small seeded generator (mulberry32): the same seed always gives the same numbers in [0, 1). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function cubicAt(c: Cubic, t: number): Point {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const d = 3 * u * t * t
  const e = t * t * t
  return {
    x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x,
    y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y,
  }
}

export function cubicTangent(c: Cubic, t: number): Point {
  const u = 1 - t
  const v = {
    x: 3 * u * u * (c[1].x - c[0].x) + 6 * u * t * (c[2].x - c[1].x) + 3 * t * t * (c[3].x - c[2].x),
    y: 3 * u * u * (c[1].y - c[0].y) + 6 * u * t * (c[2].y - c[1].y) + 3 * t * t * (c[3].y - c[2].y),
  }
  // A curve whose controls sit on its ends has no tangent there: use the chord instead.
  return length(v) < 1e-6 ? normalize(sub(c[3], c[0])) : normalize(v)
}

export type Sample = { t: number; p: Point; tangent: Point }

export function sampleCubic(c: Cubic, n: number): Sample[] {
  const out: Sample[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    out.push({ t, p: cubicAt(c, t), tangent: cubicTangent(c, t) })
  }
  return out
}

/** The length of a curve, measured along `n` chords. */
export function cubicLength(c: Cubic, n = 24) {
  let total = 0
  let last = c[0]
  for (let i = 1; i <= n; i++) {
    const p = cubicAt(c, i / n)
    total += distance(last, p)
    last = p
  }
  return total
}

export const cubicPath = (c: Cubic) =>
  `M${f(c[0].x)} ${f(c[0].y)}C${f(c[1].x)} ${f(c[1].y)} ${f(c[2].x)} ${f(c[2].y)} ${f(c[3].x)} ${f(c[3].y)}`

/** Two decimals are plenty for a picture and keep the markup short. */
export const f = (n: number) => (Math.round(n * 100) / 100).toString()

export function rectOfPoints(points: Point[], pad = 0): Rect {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, width: 0, height: 0 }
  return { x: x0 - pad, y: y0 - pad, width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad }
}

export function unionRect(a: Rect, b: Rect): Rect {
  const x0 = Math.min(a.x, b.x)
  const y0 = Math.min(a.y, b.y)
  const x1 = Math.max(a.x + a.width, b.x + b.width)
  const y1 = Math.max(a.y + a.height, b.y + b.height)
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// ---------- the outlines a limb is drawn with ----------

/** Where the light comes from: the upper left of the courtyard. */
export const LIGHT = normalize({ x: -0.55, y: -0.83 })

/**
 * A tapered ribbon along a curve, as an SVG path: `width(t)` across, moved sideways by `shift(t)` (positive toward
 * the curve's left-hand normal). Its far end is rounded; its near end is open, where it grows out of its parent.
 */
export function ribbonPath(
  samples: Sample[],
  width: (t: number) => number,
  shift: (t: number, normal: Point) => number = () => 0,
): string {
  const left: Point[] = []
  const right: Point[] = []
  for (const s of samples) {
    const n = { x: -s.tangent.y, y: s.tangent.x }
    const w = width(s.t) / 2
    const o = shift(s.t, n)
    left.push(add(s.p, scale(n, o + w)))
    right.push(add(s.p, scale(n, o - w)))
  }
  const last = samples.length - 1
  const capR = Math.max(0.5, width(1) / 2)
  let d = `M${f(left[0].x)} ${f(left[0].y)}`
  for (let i = 1; i <= last; i++) d += `L${f(left[i].x)} ${f(left[i].y)}`
  d += `A${f(capR)} ${f(capR)} 0 0 1 ${f(right[last].x)} ${f(right[last].y)}`
  for (let i = last - 1; i >= 0; i--) d += `L${f(right[i].x)} ${f(right[i].y)}`
  return `${d}Z`
}

/** How far a shading band moves toward the light: the share of the limb's normal that faces it. */
export const towardLight = (normal: Point) => normal.x * LIGHT.x + normal.y * LIGHT.y

/**
 * A fibre of bark: a thin line that winds along a limb, across `amplitude` of its half-width, `turns` times — the
 * twist an olive's wood grows with.
 */
export function fiberPath(samples: Sample[], width: (t: number) => number, phase: number, turns: number, amplitude: number) {
  let d = ''
  samples.forEach((s, i) => {
    const n = { x: -s.tangent.y, y: s.tangent.x }
    const o = Math.sin((s.t * turns + phase) * Math.PI * 2) * amplitude * (width(s.t) / 2)
    const p = add(s.p, scale(n, o))
    d += `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`
  })
  return d
}
