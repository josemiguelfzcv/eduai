import { levelCurve, type GradientSpec, type Surface } from './gradient'
import { niceStep, ticks } from './scale'

// The function of the gradient figure drawn as a surface over the (x, y) plane, seen from any side. It reads the same
// two functions as the view from above (value and gradient, lib/figures/gradient), so the two views can't disagree.
//
// Nothing here draws. This file says where everything lies in a box (the plane's longer side measures 1, heights
// run from 0 to TALL, and the plane itself is drawn a little below the box), how the box lands on the page for a
// view, and in which order the surface's pieces must be painted so that near ones cover far ones. That order is the
// whole of the hidden-surface work, and it is exact rather than approximate:
//
//   - The surface is one height above each point of the plane. Seen from above the horizon, a cell can only be
//     hidden by cells nearer the eye along the ground, so painting the cells row by row from the far side to the
//     near side (arrange) never puts a far cell over a near one.
//   - The surface is cut at one height, the point's own (cutSurface). Everything below that height is painted first,
//     then the level plane, then everything above it: from above the horizon, nothing below a horizontal plane can
//     hide anything on it or above it.
//
// tests/figure-surface3d.test.ts checks both against a depth buffer, pixel by pixel.

/** How tall the box stands, and how far below it the (x, y) plane is drawn; the plane's longer side measures 1. */
export const TALL = 0.62
export const GAP = 0.2
/** Halfway between the plane and the top of the box: what the view turns about. */
const MID = (TALL - GAP) / 2

const tidy = (n: number) => Number(n.toPrecision(12)) + 0

export type Box = {
  view: GradientSpec['view']
  /** Half the plane's width and half its depth. */
  hx: number
  hy: number
  /** The round heights the box runs between: they enclose the function's lowest and highest in view. */
  zLow: number
  zHigh: number
  /** One unit of x or of y (they share a scale), in the box's units. */
  unit: number
}

export function boxOf(view: GradientSpec['view'], low: number, high: number): Box {
  const spanX = view.x[1] - view.x[0]
  const spanY = view.y[1] - view.y[0]
  const unit = 1 / Math.max(spanX, spanY)
  const step = niceStep(high - low, 4)
  const zLow = tidy(Math.floor(low / step + 1e-9) * step)
  const zHigh = tidy(Math.ceil(high / step - 1e-9) * step)
  return { view, hx: (spanX * unit) / 2, hy: (spanY * unit) / 2, zLow, zHigh: zHigh > zLow ? zHigh : tidy(zLow + step), unit }
}

export const boxX = (box: Box, x: number) => (x - (box.view.x[0] + box.view.x[1]) / 2) * box.unit
export const boxY = (box: Box, y: number) => (y - (box.view.y[0] + box.view.y[1]) / 2) * box.unit
export const boxZ = (box: Box, z: number) => ((z - box.zLow) / (box.zHigh - box.zLow)) * TALL
/** Back from the box to the plane's own numbers. */
export const planeX = (box: Box, X: number) => X / box.unit + (box.view.x[0] + box.view.x[1]) / 2
export const planeY = (box: Box, Y: number) => Y / box.unit + (box.view.y[0] + box.view.y[1]) / 2

/** A view of the box on a page: parallel lines stay parallel, and nothing shrinks with distance. */
export type Projection = { cx: number; cy: number; s: number; ca: number; sa: number; ce: number; se: number }

/**
 * The view from `az` around and `el` above, on a page of the given size. The scale is the largest at which the box
 * fits whichever way it is turned and tilted, so the picture doesn't grow and shrink while it turns.
 */
export function projection(box: Box, az: number, el: number, width: number, height: number, pad = { x: 46, y: 28 }): Projection {
  const r = Math.hypot(box.hx, box.hy)
  const s = Math.max(1, Math.min((width - 2 * pad.x) / (2 * r), (height - 2 * pad.y) / Math.hypot(2 * r, TALL + GAP)))
  return { cx: width / 2, cy: height / 2, s, ca: Math.cos(az), sa: Math.sin(az), ce: Math.cos(el), se: Math.sin(el) }
}

export const screenX = (p: Projection, X: number, Y: number) => p.cx + (X * p.ca - Y * p.sa) * p.s
export const screenY = (p: Projection, X: number, Y: number, Z: number) => p.cy - ((X * p.sa + Y * p.ca) * p.se + (Z - MID) * p.ce) * p.s
/** True when a piece with that upper side shows it to the eye; false when the eye sees it from below. */
export const seenFromAbove = (p: Projection, up: readonly [number, number, number]) => -up[0] * p.sa * p.ce - up[1] * p.ca * p.ce + up[2] * p.se > 0
/** How far from the eye a point of the box is: larger is farther. */
export const depthOf = (p: Projection, X: number, Y: number, Z: number) => (X * p.sa + Y * p.ca) * p.ce - (Z - MID) * p.se

/** The point of the (x, y) plane drawn at a pixel, in the box. */
export function planeAt(p: Projection, sx: number, sy: number): [number, number] {
  const xr = (sx - p.cx) / p.s
  const yr = ((p.cy - sy) / p.s + (GAP + MID) * p.ce) / p.se
  return [xr * p.ca + yr * p.sa, -xr * p.sa + yr * p.ca]
}

/** The function sampled on a grid of cells: `cells` of them along the plane's longer side. */
export type Mesh = { nx: number; ny: number; x: Float64Array; y: Float64Array; f: Float64Array }

export function meshOf(surface: Surface, view: GradientSpec['view'], cells = 48): Mesh {
  const spanX = view.x[1] - view.x[0]
  const spanY = view.y[1] - view.y[0]
  const size = Math.max(spanX, spanY)
  const nx = Math.max(6, Math.round((cells * spanX) / size))
  const ny = Math.max(6, Math.round((cells * spanY) / size))
  const x = Float64Array.from({ length: nx + 1 }, (_, i) => view.x[0] + (spanX * i) / nx)
  const y = Float64Array.from({ length: ny + 1 }, (_, j) => view.y[0] + (spanY * j) / ny)
  const f = new Float64Array((nx + 1) * (ny + 1))
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) f[i * (ny + 1) + j] = surface.value(x[i], y[j])
  return { nx, ny, x, y, f }
}

export type Piece = {
  /** The cell it is part of: i * ny + j. */
  cell: number
  /** 0: below the height the surface is cut at. 1: at that height or above it. */
  side: 0 | 1
  /** The mean height of its cell, from 0 (the function's lowest in view) to 1 (its highest). */
  shade: number
  /** Its corners in the box, three numbers each, in order around it. */
  xyz: Float32Array
  /** Which way its upper side faces, in the box: it is seen from above when this points towards the eye, from below otherwise. */
  up: readonly [number, number, number]
  /** The level curves that cross it, lifted to their heights: X1, Y1, X2, Y2, Z for each straight piece. */
  lines: Float32Array | null
}

export type Cut = {
  below: Piece[]
  above: Piece[]
  /** Where the surface is at the height it was cut at: the level curve through the point, lifted (X1, Y1, X2, Y2). */
  edge: Float32Array
}

type Corner = [x: number, y: number, v: number]

/** Where the value `level` is crossed on the side from p to q, by the straight line between them. */
function crossing(p: Corner, q: Corner, level: number): Corner {
  const t = (level - p[2]) / (q[2] - p[2])
  return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), level]
}

/**
 * One cell at one height: the part of it below, the part at or above, and the straight pieces of the level curve
 * between them. A cell crossed twice (two opposite corners above, two below) is joined through its middle the way
 * its centre says, as the level curves of the view from above are.
 */
function cutCell(corners: Corner[], level: number): { below: Corner[][]; above: Corner[][]; edge: [Corner, Corner][] } {
  const up = corners.map((c) => c[2] >= level)
  const count = up.filter(Boolean).length
  if (count === 4) return { below: [], above: [corners], edge: [] }
  if (count === 0) return { below: [corners], above: [], edge: [] }
  const cuts: (Corner | null)[] = corners.map((c, k) => (up[k] !== up[(k + 1) % 4] ? crossing(c, corners[(k + 1) % 4], level) : null))
  if (cuts.every(Boolean)) {
    // Corners 0 and 2 are on one side and 1 and 3 on the other. The side the centre is on reaches across the middle.
    const [m0, m1, m2, m3] = cuts as Corner[]
    const centreUp = (corners[0][2] + corners[1][2] + corners[2][2] + corners[3][2]) / 4 >= level
    const across = (a: number): Corner[][] => [[corners[a], cuts[a] as Corner, cuts[(a + 1) % 4] as Corner, corners[(a + 2) % 4], cuts[(a + 2) % 4] as Corner, cuts[(a + 3) % 4] as Corner]]
    const apart = (a: number): Corner[][] => [
      [cuts[(a + 3) % 4] as Corner, corners[a], cuts[a] as Corner],
      [cuts[(a + 1) % 4] as Corner, corners[(a + 2) % 4], cuts[(a + 2) % 4] as Corner],
    ]
    const high = up[0] ? 0 : 1 // the first corner that is at or above the level
    const low = 1 - high
    return centreUp
      ? { above: across(high), below: apart(low), edge: high === 0 ? [[m0, m1], [m2, m3]] : [[m1, m2], [m3, m0]] }
      : { above: apart(high), below: across(low), edge: high === 0 ? [[m3, m0], [m1, m2]] : [[m0, m1], [m2, m3]] }
  }
  const sides: [Corner[], Corner[]] = [[], []]
  for (let k = 0; k < 4; k++) {
    sides[up[k] ? 1 : 0].push(corners[k])
    const m = cuts[k]
    if (m) {
      sides[0].push(m)
      sides[1].push(m)
    }
  }
  const [a, b] = cuts.filter((c): c is Corner => c !== null)
  return { below: [sides[0]], above: [sides[1]], edge: [[a, b]] }
}

/** The surface cell by cell, made once for a function and a view: what cutting it at any height starts from. */
export type Skin = {
  mesh: Mesh
  box: Box
  cells: {
    /** The cell whole, as a piece below the cut and as a piece above it. */
    below: Piece
    above: Piece
    /** Its lowest and highest corners. */
    min: number
    max: number
    /** The height of each of its level curves' straight pieces, in the order of `below.lines`: lowest first. */
    heights: Float64Array | null
  }[]
}

/** `levels`: the heights whose level curves are drawn on the surface, lowest first. `low`, `high`: the function's lowest and highest in view. */
export function skinOf(mesh: Mesh, box: Box, low: number, high: number, levels: number[] = []): Skin {
  const { nx, ny } = mesh
  const span = high - low || 1
  const cells: Skin['cells'] = []
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const corners = cornersOf(mesh, i, j)
      const values = corners.map((c) => c[2])
      const min = Math.min(...values)
      const max = Math.max(...values)
      const shade = Math.min(1, Math.max(0, ((values[0] + values[1] + values[2] + values[3]) / 4 - low) / span))
      const lines: number[] = []
      const heights: number[] = []
      for (const value of levels) {
        if (!(value > min && value < max)) continue
        for (const [a, b] of cutCell(corners, value).edge) {
          lines.push(boxX(box, a[0]), boxY(box, a[1]), boxX(box, b[0]), boxY(box, b[1]), boxZ(box, value))
          heights.push(value)
        }
      }
      const cell = i * ny + j
      const xyz = pack(box, corners)
      // Across the cell one way and the other: their cross product points out of the upper side.
      const [ax, az, by, bz] = [xyz[3] - xyz[0], xyz[5] - xyz[2], xyz[10] - xyz[1], xyz[11] - xyz[2]]
      const up = [-by * az, -ax * bz, ax * by] as const
      const drawn = lines.length ? Float32Array.from(lines) : null
      cells.push({
        below: { cell, side: 0, shade, xyz, up, lines: drawn },
        above: { cell, side: 1, shade, xyz, up, lines: drawn },
        min,
        max,
        heights: heights.length ? Float64Array.from(heights) : null,
      })
    }
  return { mesh, box, cells }
}

const cornersOf = (mesh: Mesh, i: number, j: number): Corner[] => {
  const at = (a: number, b: number): Corner => [mesh.x[a], mesh.y[b], mesh.f[a * (mesh.ny + 1) + b]]
  return [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
}

function pack(box: Box, points: Corner[]): Float32Array {
  const xyz = new Float32Array(points.length * 3)
  points.forEach((p, k) => xyz.set([boxX(box, p[0]), boxY(box, p[1]), boxZ(box, p[2])], 3 * k))
  return xyz
}

/**
 * The surface as pieces to paint, cut at the height `level`. A piece never crosses the cut: it lies wholly below
 * the level plane, or wholly on and above it. Only the cells the level passes through are worked out again.
 */
export function cutSurface(skin: Skin, level: number): Cut {
  const { mesh, box } = skin
  const below: Piece[] = []
  const above: Piece[] = []
  const edge: number[] = []
  skin.cells.forEach((whole, cell) => {
    if (whole.min >= level) return void above.push(whole.above)
    if (whole.max < level) return void below.push(whole.below)
    const corners = cornersOf(mesh, Math.floor(cell / mesh.ny), cell % mesh.ny)
    const parts = cutCell(corners, level)
    const { shade, up } = whole.below
    const first = [below.length, above.length]
    for (const points of parts.below) below.push({ cell, side: 0, shade, xyz: pack(box, points), up, lines: null })
    for (const points of parts.above) above.push({ cell, side: 1, shade, xyz: pack(box, points), up, lines: null })
    for (const [a, b] of parts.edge) edge.push(boxX(box, a[0]), boxY(box, a[1]), boxX(box, b[0]), boxY(box, b[1]))
    // The cell's other level curves go with whichever part they lie on: the last of that part to be painted.
    const lines = whole.below.lines
    if (lines && whole.heights) {
      let split = 0
      while (split < whole.heights.length && whole.heights[split] < level) split++
      // A level curve at the very height of the cut is the cut itself, drawn apart.
      let after = split
      while (after < whole.heights.length && whole.heights[after] <= level) after++
      if (split > 0 && below.length > first[0]) below[below.length - 1].lines = lines.subarray(0, split * 5)
      if (after < whole.heights.length && above.length > first[1]) above[above.length - 1].lines = lines.subarray(after * 5)
    }
  })
  return { below, above, edge: Float32Array.from(edge) }
}

/**
 * Pieces in the order they are painted for a view turned by `az`: the far side of the plane first. A cell can only be
 * hidden by cells nearer the eye along both of the plane's directions, so going through the rows from far to near,
 * and through each row from far to near, never paints a far cell over a near one.
 */
export function arrange(pieces: Piece[], nx: number, ny: number, az: number): Piece[] {
  // Along the ground, the eye looks in the direction (sin az, cos az): larger x is farther when sin az is positive.
  const farHighI = Math.sin(az) >= 0
  const farHighJ = Math.cos(az) >= 0
  const rank = (cell: number) => {
    const i = Math.floor(cell / ny)
    const j = cell % ny
    return (farHighI ? nx - 1 - i : i) * ny + (farHighJ ? ny - 1 - j : j)
  }
  return [...pieces].sort((a, b) => rank(a.cell) - rank(b.cell))
}

/** Level curves on the (x, y) plane, in the box: X1, Y1, X2, Y2 for each straight piece. The view from above draws the same curves. */
export function curvesOnPlane(surface: Surface, box: Box, levels: number[], n = 64): Float32Array {
  const out: number[] = []
  for (const level of levels)
    for (const [x1, y1, x2, y2] of levelCurve(surface, box.view, level, n)) out.push(boxX(box, x1), boxY(box, y1), boxX(box, x2), boxY(box, y2))
  return Float32Array.from(out)
}

export type PlaneArrow = {
  /** Where it starts and where it ends on the plane, in the box. */
  from: [number, number]
  to: [number, number]
  /** Its head: the tip and the two back corners, on the plane. */
  head: [number, number][]
  /** The surface straight above the arrow, from the point to as far as the arrow goes inside the view: X, Y, Z. */
  above: Float32Array
}

/**
 * The gradient at (x, y) as an arrow lying on the (x, y) plane, drawn `scale` units of the plane for each unit of
 * its length: the very arrow of the view from above. The gradient is a vector of the plane, with no height of its
 * own; what the surface does above it is given apart, as a line on the surface.
 */
export function arrowOnPlane(surface: Surface, box: Box, x: number, y: number, scale: number): PlaneArrow {
  const [gx, gy] = surface.gradient(x, y)
  const from: [number, number] = [boxX(box, x), boxY(box, y)]
  const to: [number, number] = [boxX(box, x + scale * gx), boxY(box, y + scale * gy)]
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const ux = length ? (to[0] - from[0]) / length : 0
  const uy = length ? (to[1] - from[1]) / length : 0
  const h = Math.min(0.07, length * 0.6)
  const head: [number, number][] = [to, [to[0] - ux * h - uy * h * 0.42, to[1] - uy * h + ux * h * 0.42], [to[0] - ux * h + uy * h * 0.42, to[1] - uy * h - ux * h * 0.42]]
  // As far along the arrow as the view goes.
  let reach = 1
  const limit = (start: number, step: number, lowest: number, highest: number) => {
    if (step > 0) reach = Math.min(reach, (highest - start) / step)
    else if (step < 0) reach = Math.min(reach, (lowest - start) / step)
  }
  limit(x, scale * gx, box.view.x[0], box.view.x[1])
  limit(y, scale * gy, box.view.y[0], box.view.y[1])
  reach = Math.max(0, reach)
  const steps = 24
  const above = new Float32Array((steps + 1) * 3)
  for (let k = 0; k <= steps; k++) {
    const px = x + ((scale * gx * reach) * k) / steps
    const py = y + ((scale * gy * reach) * k) / steps
    above.set([boxX(box, px), boxY(box, py), boxZ(box, surface.value(px, py))], 3 * k)
  }
  return { from, to, head, above }
}

export type Axes = {
  /** The edge of the plane along x that is nearer the eye: its Y, which way is outwards, and the values marked. */
  x: { Y: number; out: 1 | -1; ticks: number[] }
  /** The same for the edge along y. */
  y: { X: number; out: 1 | -1; ticks: number[] }
  /** The corner the height's scale stands on: the one drawn farthest to the left, so the surface never crosses it. */
  z: { X: number; Y: number; ticks: number[] }
}

export function axesOf(box: Box, az: number): Axes {
  const sin = Math.sin(az)
  const cos = Math.cos(az)
  const nearY = cos >= 0 ? -1 : 1
  const nearX = sin >= 0 ? -1 : 1
  return {
    x: { Y: nearY * box.hy, out: nearY, ticks: ticks(box.view.x[0], box.view.x[1], 4) },
    y: { X: nearX * box.hx, out: nearX, ticks: ticks(box.view.y[0], box.view.y[1], 4) },
    // Across the page a point lies at X cos az - Y sin az: the corner that makes it smallest.
    z: { X: (cos >= 0 ? -1 : 1) * box.hx, Y: (sin >= 0 ? 1 : -1) * box.hy, ticks: ticks(box.zLow, box.zHigh, 4) },
  }
}
