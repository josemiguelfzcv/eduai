import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { arrowScale, gradientAt, levelCurve, levelValues, surfaceOf, surfaceStats, TILT, VIEW_START, type GradientSpec, type SurfaceSpec } from '../app/lib/figures/gradient'
import { ticks } from '../app/lib/figures/scale'
import {
  arrange,
  arrowOnPlane,
  axesOf,
  boxOf,
  boxX,
  boxY,
  boxZ,
  curvesOnPlane,
  cutSurface,
  depthOf,
  GAP,
  meshOf,
  planeAt,
  planeX,
  planeY,
  projection,
  screenX,
  screenY,
  skinOf,
  TALL,
  type Box,
  type Piece,
  type Projection,
} from '../app/lib/figures/surface3d'

// The surface view's contract. It draws the same function as the view from above, from the same two functions, and
// what it hides is hidden exactly: the order the pieces are painted in is checked here against a depth buffer, pixel
// by pixel, for every family of function, from every side and at every tilt the view allows.

const VIEW: GradientSpec['view'] = { x: [-3, 3], y: [-3, 3] }
const WIDE: GradientSpec['view'] = { x: [-4, 4], y: [-2, 2] }
const FUNCTIONS: Record<string, SurfaceSpec> = {
  bowl: { kind: 'quadratic', a: 1, b: 1 },
  saddle: { kind: 'quadratic', a: 1, b: -1 },
  tilted: { kind: 'quadratic', a: 0.5, b: -1, c: 1.5, d: 2, e: -1 },
  hill: { kind: 'hill', height: 4, width: 0.8, cx: 0.5, cy: -0.5 },
  hollow: { kind: 'hill', height: -3, width: 1.2 },
  waves: { kind: 'waves', amplitude: 4, kx: 1.5, ky: 1.5 },
}
const TURNS = [-2.75, -1.9, VIEW_START.az, 0, 0.45, 1.3, 2.2, 3.05]
const TILTS = [TILT[0], VIEW_START.el, 0.95, TILT[1]]

const close = (a: number, b: number, eps: number) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`)

function sceneOf(fn: SurfaceSpec, view: GradientSpec['view'], point: [number, number], cells = 48) {
  const surface = surfaceOf(fn)
  const stats = surfaceStats(surface, view)
  const box = boxOf(view, stats.low, stats.high)
  const levels = levelValues(stats.low, stats.high)
  const mesh = meshOf(surface, view, cells)
  const skin = skinOf(mesh, box, stats.low, stats.high, levels)
  const level = surface.value(point[0], point[1])
  return { surface, stats, box, levels, mesh, skin, level, cut: cutSurface(skin, level) }
}

// ---------- a depth buffer to check the painting order against ----------

type Drawn = { id: number; xyz: Float32Array }

/**
 * Draws triangles (each shape as a fan from its first corner) into a small page. With `nearest`, a pixel keeps the
 * shape nearest the eye, as a depth buffer does; without it, the last shape drawn, as paint does. Returns, for each
 * pixel, which shape it shows and how far that shape is there.
 */
function raster(p: Projection, shapes: Drawn[], width: number, height: number, nearest: boolean) {
  const far = new Float32Array(width * height).fill(Infinity)
  const owner = new Int32Array(width * height).fill(-2)
  for (const shape of shapes) {
    const n = shape.xyz.length / 3
    const sx: number[] = []
    const sy: number[] = []
    const sd: number[] = []
    for (let k = 0; k < n; k++) {
      const [X, Y, Z] = [shape.xyz[3 * k], shape.xyz[3 * k + 1], shape.xyz[3 * k + 2]]
      sx.push(screenX(p, X, Y))
      sy.push(screenY(p, X, Y, Z))
      sd.push(depthOf(p, X, Y, Z))
    }
    for (let k = 1; k + 1 < n; k++) {
      const [ax, ay, bx, by, cx, cy] = [sx[0], sy[0], sx[k], sy[k], sx[k + 1], sy[k + 1]]
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
      if (Math.abs(area) < 1e-9) continue
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)))
      const x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)))
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)))
      const y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)))
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5
          const py = y + 0.5
          const wb = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area
          const wc = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area
          const wa = 1 - wb - wc
          if (wa < 0 || wb < 0 || wc < 0) continue
          const d = wa * sd[0] + wb * sd[k] + wc * sd[k + 1]
          const at = y * width + x
          if (!nearest || d < far[at]) {
            far[at] = d
            owner[at] = shape.id
          }
        }
    }
  }
  return { far, owner }
}

/**
 * How many pixels show a shape other than the one nearest the eye there, and farther than it by more than a hair
 * (two shapes that meet along an edge are equally near along it), and how many pixels are covered at all.
 */
function wrongPixels(p: Projection, painted: Drawn[], width = 220, height = 200) {
  const truth = raster(p, painted, width, height, true)
  const paint = raster(p, painted, width, height, false)
  let wrong = 0
  let covered = 0
  for (let k = 0; k < truth.far.length; k++) {
    if (truth.far[k] === Infinity) continue
    covered++
    if (paint.owner[k] !== truth.owner[k] && paint.far[k] > truth.far[k] + 2e-3) wrong++
  }
  return { wrong, covered }
}

const planeOf = (box: Box, level: number): Drawn => {
  const Z = boxZ(box, level)
  return { id: -1, xyz: Float32Array.from([-box.hx, -box.hy, Z, box.hx, -box.hy, Z, box.hx, box.hy, Z, -box.hx, box.hy, Z]) }
}

/** What is painted, in order: everything below the cut from far to near, the level plane, everything above from far to near. */
function painted(s: ReturnType<typeof sceneOf>, az: number, withPlane: boolean): Drawn[] {
  const { nx, ny } = s.mesh
  const pieces = [...arrange(s.cut.below, nx, ny, az), ...arrange(s.cut.above, nx, ny, az)].map((piece, id) => ({ id, xyz: piece.xyz }))
  return withPlane ? [...pieces.slice(0, s.cut.below.length), planeOf(s.box, s.level), ...pieces.slice(s.cut.below.length)] : pieces
}

describe('the surface view of the gradient figure', () => {
  test('the box is the plane at one scale, between round heights that enclose the function', () => {
    const square = boxOf(VIEW, -0.3, 17.6)
    assert.deepEqual([square.hx, square.hy, square.zLow, square.zHigh], [0.5, 0.5, -5, 20])
    const wide = boxOf(WIDE, 0, 4)
    assert.deepEqual([wide.hx, wide.hy, wide.zLow, wide.zHigh], [0.5, 0.25, 0, 4])
    // One unit of x is as long as one unit of y, so a right angle on the plane stays one.
    close(boxX(wide, 1) - boxX(wide, 0), boxY(wide, 1) - boxY(wide, 0), 1e-12)
    for (const x of [-4, -1.25, 0, 3.5]) close(planeX(wide, boxX(wide, x)), x, 1e-12)
    for (const y of [-2, 0.75, 2]) close(planeY(wide, boxY(wide, y)), y, 1e-12)
    assert.deepEqual([boxZ(square, -5), boxZ(square, 20)], [0, TALL])
    // A function that only just reaches a round value still gets a box with room in it.
    const thin = boxOf(VIEW, 2, 2.0000001)
    assert.ok(thin.zHigh > thin.zLow)
  })

  test('whichever way it is turned and tilted, the whole box stays on the page at one size', () => {
    for (const view of [VIEW, WIDE])
      for (const [width, height] of [[364, 350], [460, 446], [600, 560]]) {
        const box = boxOf(view, 0, 1)
        const scales = new Set<number>()
        for (let az = -Math.PI; az <= Math.PI; az += 0.19)
          for (let el = TILT[0]; el <= TILT[1] + 1e-9; el += (TILT[1] - TILT[0]) / 9) {
            const p = projection(box, az, el, width, height)
            scales.add(p.s)
            for (const X of [-box.hx, box.hx])
              for (const Y of [-box.hy, box.hy])
                for (const Z of [-GAP, TALL]) {
                  const x = screenX(p, X, Y)
                  const y = screenY(p, X, Y, Z)
                  assert.ok(x >= 45.5 && x <= width - 45.5 && y >= 27.5 && y <= height - 27.5, `(${x}, ${y}) leaves a page of ${width} by ${height}`)
                }
          }
        assert.equal(scales.size, 1)
      }
  })

  test('a pixel on the plane goes back to the point of the plane drawn there', () => {
    const box = boxOf(WIDE, -2, 3)
    for (const az of TURNS)
      for (const el of TILTS) {
        const p = projection(box, az, el, 460, 446)
        for (const [X, Y] of [[0, 0], [box.hx, -box.hy], [-0.31, 0.12], [0.2, 0.25]]) {
          const [bx, by] = planeAt(p, screenX(p, X, Y), screenY(p, X, Y, -GAP))
          close(bx, X, 1e-9)
          close(by, Y, 1e-9)
        }
      }
  })

  test('cut at a height, the surface is the same surface: nothing lost, nothing on the wrong side', () => {
    for (const [name, fn] of Object.entries(FUNCTIONS)) {
      const s = sceneOf(fn, VIEW, [1.5, 1])
      const range = s.stats.high - s.stats.low
      for (const level of [s.level, s.stats.low + 0.37 * range, s.stats.low + 0.5 * range, s.stats.low - 1, s.stats.high + 1]) {
        const cut = cutSurface(s.skin, level)
        const Z = boxZ(s.box, level)
        let area = 0
        for (const piece of [...cut.below, ...cut.above]) {
          const n = piece.xyz.length / 3
          for (let k = 0; k < n; k++) {
            const z = piece.xyz[3 * k + 2]
            assert.ok(piece.side === 0 ? z <= Z + 1e-6 : z >= Z - 1e-6, `${name}: a corner at ${z} is on the wrong side of ${Z}`)
            const m = (k + 1) % n
            area += (piece.xyz[3 * k] * piece.xyz[3 * m + 1] - piece.xyz[3 * m] * piece.xyz[3 * k + 1]) / 2
          }
        }
        // Seen from above, the pieces tile the plane exactly once.
        close(Math.abs(area), 4 * s.box.hx * s.box.hy, 1e-5)
        // Where it was cut is the level curve at that height: the function is at that height there, up to the grid.
        for (let k = 0; k < cut.edge.length; k += 2) {
          const value = s.surface.value(planeX(s.box, cut.edge[k]), planeY(s.box, cut.edge[k + 1]))
          close(value, level, 0.012 * range)
        }
        if (level > s.stats.low + 0.01 * range && level < s.stats.high - 0.01 * range) assert.ok(cut.edge.length > 0, `${name}: no cut at ${level}`)
        else if (level < s.stats.low || level > s.stats.high) assert.equal(cut.edge.length, 0)
      }
    }
  })

  test('the level curves drawn on the surface are the ones on the plane, each at its own height and on its own side of the cut', () => {
    for (const [name, fn] of Object.entries(FUNCTIONS)) {
      const s = sceneOf(fn, VIEW, [0.4, -1.1])
      const heights = s.levels.map((v) => boxZ(s.box, v))
      const cutAt = boxZ(s.box, s.level)
      let drawn = 0
      for (const piece of [...s.cut.below, ...s.cut.above]) {
        if (!piece.lines) continue
        for (let k = 0; k < piece.lines.length; k += 5) {
          const Z = piece.lines[k + 4]
          drawn++
          assert.ok(heights.some((h) => Math.abs(h - Z) < 1e-6), `${name}: a curve at a height that is not a level`)
          assert.ok(piece.side === 0 ? Z < cutAt : Z > cutAt, `${name}: a curve on the wrong side of the cut`)
        }
      }
      const all = s.skin.cells.reduce((n, cell) => n + (cell.heights?.length ?? 0), 0)
      const atTheCut = s.skin.cells.reduce((n, cell) => n + (cell.heights ? [...cell.heights].filter((h) => h === s.level).length : 0), 0)
      assert.equal(drawn, all - atTheCut, name)
      assert.ok(all > 50, `${name}: only ${all} pieces of level curve`)
      // On the plane they are the view from above's own curves.
      const onPlane = curvesOnPlane(s.surface, s.box, s.levels)
      const fromAbove = s.levels.flatMap((level) => levelCurve(s.surface, VIEW, level, 64))
      assert.equal(onPlane.length, fromAbove.length * 4)
      fromAbove.slice(0, 40).forEach(([x1, y1, x2, y2], k) => {
        close(planeX(s.box, onPlane[4 * k]), x1, 1e-5)
        close(planeY(s.box, onPlane[4 * k + 1]), y1, 1e-5)
        close(planeX(s.box, onPlane[4 * k + 2]), x2, 1e-5)
        close(planeY(s.box, onPlane[4 * k + 3]), y2, 1e-5)
      })
    }
  })

  test('nothing far is ever painted over something near: the painting order against a depth buffer', () => {
    let pixels = 0
    let views = 0
    for (const [name, fn] of Object.entries(FUNCTIONS))
      for (const view of name === 'waves' ? [VIEW, WIDE] : [VIEW]) {
        const s = sceneOf(fn, view, name === 'saddle' ? [0, 0] : [view.x[1] * 0.4, view.y[0] * 0.35])
        for (const az of TURNS)
          for (const el of TILTS)
            for (const withPlane of [false, true]) {
              const p = projection(s.box, az, el, 220, 200, { x: 8, y: 8 })
              const { wrong, covered } = wrongPixels(p, painted(s, az, withPlane))
              assert.equal(wrong, 0, `${name}, turned ${az}, tilted ${el}${withPlane ? ', with the plane' : ''}: ${wrong} of ${covered} pixels show something hidden`)
              assert.ok(covered > 1000, `${name}: only ${covered} pixels drawn`)
              pixels += covered
              views++
            }
      }
    // Several hundred views and millions of pixels, none wrong.
    assert.ok(views >= 400 && pixels > 3e6, `${views} views, ${pixels} pixels`)
  })

  test('the check has teeth: painted near side first, thousands of pixels show what should be hidden', () => {
    const s = sceneOf(FUNCTIONS.waves, VIEW, [1.2, -0.9])
    const p = projection(s.box, VIEW_START.az, VIEW_START.el, 220, 200, { x: 8, y: 8 })
    const backwards = arrange([...s.cut.below, ...s.cut.above], s.mesh.nx, s.mesh.ny, VIEW_START.az)
      .reverse()
      .map((piece, id) => ({ id, xyz: piece.xyz }))
    assert.ok(wrongPixels(p, backwards).wrong > 2000)
    // And with the level plane painted last instead of between what is below it and what is above it.
    const planeLast = [...painted(s, VIEW_START.az, false), planeOf(s.box, s.level)]
    assert.ok(wrongPixels(p, planeLast).wrong > 500)
  })

  test('the far side of the plane is painted first, from every side', () => {
    const s = sceneOf(FUNCTIONS.bowl, WIDE, [1, 0.5])
    const { nx, ny } = s.mesh
    const pieces = [...s.cut.below, ...s.cut.above]
    for (const az of TURNS) {
      const order = arrange(pieces, nx, ny, az)
      assert.equal(order.length, pieces.length)
      assert.equal(new Set(order).size, pieces.length)
      const p = projection(s.box, az, VIEW_START.el, 400, 400)
      // Along the ground: how far the middle of a piece's cell is.
      const ground = (piece: Piece) => {
        const i = Math.floor(piece.cell / ny)
        const j = piece.cell % ny
        return depthOf(p, boxX(s.box, (s.mesh.x[i] + s.mesh.x[i + 1]) / 2), boxY(s.box, (s.mesh.y[j] + s.mesh.y[j + 1]) / 2), 0)
      }
      const depths = order.map(ground)
      close(depths[0], Math.max(...depths), 1e-9)
      close(depths[depths.length - 1], Math.min(...depths), 1e-9)
    }
  })

  test('the arrow is the gradient of the view from above, lying on the plane; the surface above it is given apart', () => {
    for (const [name, fn] of Object.entries(FUNCTIONS)) {
      const s = sceneOf(fn, VIEW, [1.5, 1])
      const scale = arrowScale(s.stats.steepest, VIEW)
      for (const [x, y] of [[1.5, 1], [-2.5, 2.75], [0.25, -0.5]] as const) {
        const g = gradientAt(s.surface, x, y)
        const arrow = arrowOnPlane(s.surface, s.box, x, y, scale)
        close(planeX(s.box, arrow.from[0]), x, 1e-12)
        close(planeY(s.box, arrow.from[1]), y, 1e-12)
        close(planeX(s.box, arrow.to[0]), x + scale * g.gx, 1e-9)
        close(planeY(s.box, arrow.to[1]), y + scale * g.gy, 1e-9)
        assert.deepEqual(arrow.head[0], arrow.to)
        // The line on the surface starts at the point's own height and stays on the surface and inside the view.
        close(arrow.above[2], boxZ(s.box, s.surface.value(x, y)), 1e-6)
        for (let k = 0; k < arrow.above.length; k += 3) {
          const px = planeX(s.box, arrow.above[k])
          const py = planeY(s.box, arrow.above[k + 1])
          assert.ok(px >= -3 - 1e-6 && px <= 3 + 1e-6 && py >= -3 - 1e-6 && py <= 3 + 1e-6, `${name}: the line leaves the view at (${px}, ${py})`)
          close(arrow.above[k + 2], boxZ(s.box, s.surface.value(px, py)), 1e-5)
          // It runs straight along the arrow: from the point, in the gradient's direction.
          if (g.length > 1e-9) close((px - x) * g.gy - (py - y) * g.gx, 0, 1e-5 * Math.max(1, g.length))
        }
      }
    }
    // An arrow that would leave the view stops its line on the surface at the edge.
    const s = sceneOf(FUNCTIONS.bowl, VIEW, [2.9, 0])
    const arrow = arrowOnPlane(s.surface, s.box, 2.9, 0, 0.25)
    assert.ok(planeX(s.box, arrow.to[0]) > 3)
    close(planeX(s.box, arrow.above[arrow.above.length - 3]), 3, 1e-6)
  })

  test('the scales sit where they can be read: the near edges of the plane, and the corner farthest to the left', () => {
    const box = boxOf(WIDE, -2, 7.5)
    for (const az of TURNS) {
      const axes = axesOf(box, az)
      const p = projection(box, az, VIEW_START.el, 460, 446)
      // Nearer, or as near when the view looks straight along that edge.
      assert.ok(depthOf(p, 0, axes.x.Y, 0) <= depthOf(p, 0, -axes.x.Y, 0))
      assert.ok(depthOf(p, axes.y.X, 0, 0) <= depthOf(p, -axes.y.X, 0, 0))
      assert.equal(Math.sign(axes.x.Y), axes.x.out)
      assert.equal(Math.sign(axes.y.X), axes.y.out)
      const corners = [-box.hx, box.hx].flatMap((X) => [-box.hy, box.hy].map((Y) => screenX(p, X, Y)))
      close(screenX(p, axes.z.X, axes.z.Y), Math.min(...corners), 1e-9)
      assert.deepEqual(axes.x.ticks, ticks(-4, 4, 4))
      assert.deepEqual(axes.y.ticks, ticks(-2, 2, 4))
      assert.deepEqual(axes.z.ticks, ticks(box.zLow, box.zHigh, 4))
      assert.ok(axes.z.ticks.every((v) => v >= box.zLow && v <= box.zHigh))
    }
  })
})
