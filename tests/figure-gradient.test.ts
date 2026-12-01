import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { GRADIENT, VARIANTS } from '../app/dev/figures/samples'
import {
  arrowScale,
  arrowScaleWords,
  gradientAt,
  gradientField,
  levelCurve,
  levelValues,
  plain,
  pointDecimals,
  pointRange,
  pointStep,
  sumTex,
  surfaceOf,
  surfaceStats,
  TILT,
  VIEW_START,
  type GradientSpec,
  type GradientState,
  type SurfaceSpec,
} from '../app/lib/figures/gradient'
import { readFigure } from '../app/lib/figures/registry'
import { parseSection } from '../app/lib/written-lesson'

// The gradient figure's contract: the arrow is the gradient of the very function whose level curves are drawn. The
// gradient written by hand for each family is checked against the function itself (by differences), the level
// curves against the function's values, and the two against each other: the gradient crosses the level curve at a
// right angle and points the way the function rises fastest.

const VIEW = { x: [-3, 3] as [number, number], y: [-3, 3] as [number, number] }
const SURFACES: SurfaceSpec[] = [
  { kind: 'quadratic', a: 1, b: 1 },
  { kind: 'quadratic', a: 1, b: -1 },
  { kind: 'quadratic', a: 0.5, b: 2, c: -1, d: 3, e: -0.25 },
  { kind: 'quadratic', a: 0, b: 0, d: 2, e: -1 },
  { kind: 'quadratic', a: -1.5, b: -0.5, c: 0.75 },
  { kind: 'hill', height: 2, width: 1 },
  { kind: 'hill', height: -1.5, width: 1.5, cx: 1, cy: -0.5 },
  { kind: 'waves' },
  { kind: 'waves', amplitude: 2, kx: 2, ky: 0.5 },
]
const SPEC: GradientSpec = {
  type: 'gradient_field',
  v: 1,
  title: 'The gradient of a bowl',
  goal: 'See which way the gradient points.',
  function: { kind: 'quadratic', a: 1, b: 1 },
  view: VIEW,
  point: { x: 1.5, y: 1 },
  controls: ['point', 'curves', 'field'],
}
const { initial, clamp, describe: words, check, facts } = gradientField
/** How the figure opens unless told otherwise: seen from above. The view's angles wait for the surface. */
const FROM_ABOVE = { surface: false, plane: false, az: VIEW_START.az, el: VIEW_START.el }

/** Points spread evenly over the view, the same every run. */
function* points(count: number): Generator<[number, number]> {
  for (let i = 1; i <= count; i++) yield [-3 + 6 * ((i * 0.6180339887498949) % 1), -3 + 6 * ((i * 0.7548776662466927) % 1)]
}
const close = (actual: number, expected: number, tolerance: number, what = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} is not within ${tolerance} of ${expected}`)

describe('each function and its gradient', () => {
  test('the gradient written for each family is the derivative of that same function', () => {
    for (const spec of SURFACES) {
      const f = surfaceOf(spec)
      for (const [x, y] of points(400)) {
        const h = 1e-5
        const [gx, gy] = f.gradient(x, y)
        const dx = (f.value(x + h, y) - f.value(x - h, y)) / (2 * h)
        const dy = (f.value(x, y + h) - f.value(x, y - h)) / (2 * h)
        const size = Math.max(1, Math.hypot(gx, gy))
        close(gx, dx, 2e-8 * size, `df/dx of ${JSON.stringify(spec)} at (${x}, ${y})`)
        close(gy, dy, 2e-8 * size, `df/dy of ${JSON.stringify(spec)} at (${x}, ${y})`)
      }
    }
  })

  test('the function rises fastest along its gradient, at a rate equal to the gradient’s length', () => {
    for (const spec of SURFACES) {
      const f = surfaceOf(spec)
      for (const [x, y] of points(60)) {
        const { gx, gy, length } = gradientAt(f, x, y)
        if (length < 1e-3) continue
        const h = 1e-5
        const rate = (angle: number) => (f.value(x + h * Math.cos(angle), y + h * Math.sin(angle)) - f.value(x - h * Math.cos(angle), y - h * Math.sin(angle))) / (2 * h)
        const along = rate(Math.atan2(gy, gx))
        close(along, length, 1e-6 * Math.max(1, length), 'the rate of change along the gradient')
        // No other direction climbs faster, and at right angles to it the function doesn't change at all.
        for (let k = 0; k < 24; k++) assert.ok(rate((k * Math.PI) / 12) <= along + 1e-6 * Math.max(1, length))
        close(rate(Math.atan2(gy, gx) + Math.PI / 2), 0, 1e-6 * Math.max(1, length), 'the rate of change across the gradient')
      }
    }
  })

  test('known values: the bowl, the saddle and the hill', () => {
    const bowl = surfaceOf({ kind: 'quadratic', a: 1, b: 1 })
    assert.equal(bowl.value(1.5, 1), 3.25)
    assert.deepEqual(bowl.gradient(1.5, 1), [3, 2])
    assert.deepEqual(bowl.gradient(0, 0), [0, 0])
    const saddle = surfaceOf({ kind: 'quadratic', a: 1, b: -1 })
    assert.equal(saddle.value(1, 1), 0)
    assert.deepEqual(saddle.gradient(1, 1), [2, -2])
    const top = surfaceOf({ kind: 'hill', height: 2, width: 1.2, cx: 0.5, cy: -1 })
    assert.equal(top.value(0.5, -1), 2)
    assert.deepEqual(top.gradient(0.5, -1).map((v) => v + 0), [0, 0])
    // Away from the top, the gradient of a hill points back toward it.
    const [gx, gy] = top.gradient(2, 0.5)
    assert.ok(gx < 0 && gy < 0)
    close(gx / gy, (2 - 0.5) / (0.5 + 1), 1e-12, 'it points straight at the centre')
  })
})

describe('the formulas the figure writes', () => {
  test('are the functions it computes, written the way a lesson writes them', () => {
    const tex = (spec: SurfaceSpec) => {
      const f = surfaceOf(spec)
      return [f.tex, ...f.gradientTex]
    }
    assert.deepEqual(tex({ kind: 'quadratic', a: 1, b: 1 }), ['x^2 + y^2', '2x', '2y'])
    assert.deepEqual(tex({ kind: 'quadratic', a: 1, b: -1 }), ['x^2 - y^2', '2x', '-2y'])
    assert.deepEqual(tex({ kind: 'quadratic', a: 0.5, b: 2, c: -1, d: 3, e: -0.25 }), ['0.5x^2 + 2y^2 - xy + 3x - 0.25y', 'x - y + 3', '-x + 4y - 0.25'])
    assert.deepEqual(tex({ kind: 'quadratic', a: 0, b: 0, d: 2, e: -1 }), ['2x - y', '2', '-1'])
    assert.deepEqual(tex({ kind: 'quadratic', a: -1, b: 0, e: 1 }), ['-x^2 + y', '-2x', '1'])
    assert.deepEqual(tex({ kind: 'hill', height: 2, width: 1 }), ['2e^{-\\frac{x^2 + y^2}{2}}', '-x\\,f', '-y\\,f'])
    assert.deepEqual(tex({ kind: 'hill', height: -1.5, width: 1.5, cx: 1, cy: -0.5 }), [
      '-1.5e^{-\\frac{(x - 1)^2 + (y + 0.5)^2}{4.5}}',
      '-\\frac{x - 1}{2.25}\\,f',
      '-\\frac{y + 0.5}{2.25}\\,f',
    ])
    assert.deepEqual(tex({ kind: 'waves' }), ['\\sin x\\,\\cos y', '\\cos x\\,\\cos y', '-\\sin x\\,\\sin y'])
    assert.deepEqual(tex({ kind: 'waves', amplitude: 2, kx: 2, ky: 0.5 }), ['2\\sin(2x)\\,\\cos(0.5y)', '4\\cos(2x)\\,\\cos(0.5y)', '-\\sin(2x)\\,\\sin(0.5y)'])
    assert.equal(sumTex([[0, 'x'], [0, '']]), '0')
    assert.equal(sumTex([[-1, 'x'], [1, 'y'], [-2.5, '']]), '-x + y - 2.5')
  })

  test('every formula is one KaTeX can draw, and reads sensibly as plain words', () => {
    for (const spec of SURFACES) {
      const f = surfaceOf(spec)
      for (const tex of [f.tex, ...f.gradientTex]) katex.renderToString(tex, { throwOnError: true })
    }
    assert.equal(plain('x^2 - y^2'), 'x² - y²')
    assert.equal(plain('2e^{-\\frac{x^2 + y^2}{2}}'), '2exp(-(x² + y²)/(2))')
    assert.equal(plain('2\\sin(2x)\\,\\cos(0.5y)'), '2sin(2x) cos(0.5y)')
    assert.equal(plain('\\sin x\\,\\cos y'), 'sin x cos y')
  })

  test('the formula for the gradient gives the numbers of the gradient', () => {
    // Evaluate the written quadratic formulas at a point and compare with the gradient the figure computes.
    const evaluate = (tex: string, x: number, y: number) => {
      let sum = 0
      for (const term of tex.replace(/ - /g, ' + -').split(' + ')) {
        const m = /^(-?)(\d*\.?\d*)(x|y)?$/.exec(term.trim())
        assert.ok(m, `term "${term}" of "${tex}"`)
        const size = m[2] === '' ? 1 : Number(m[2])
        sum += (m[1] ? -1 : 1) * size * (m[3] === 'x' ? x : m[3] === 'y' ? y : 1)
      }
      return sum
    }
    for (const spec of SURFACES.filter((s) => s.kind === 'quadratic')) {
      const f = surfaceOf(spec)
      for (const [x, y] of points(20)) {
        const [gx, gy] = f.gradient(x, y)
        close(evaluate(f.gradientTex[0], x, y), gx, 1e-9, `${f.gradientTex[0]} at (${x}, ${y})`)
        close(evaluate(f.gradientTex[1], x, y), gy, 1e-9, `${f.gradientTex[1]} at (${x}, ${y})`)
      }
    }
  })
})

describe('level curves', () => {
  test('lie where the function has their value', () => {
    for (const spec of SURFACES) {
      const f = surfaceOf(spec)
      const stats = surfaceStats(f, VIEW)
      const levels = levelValues(stats.low, stats.high)
      assert.ok(levels.length >= 4, `${JSON.stringify(spec)} has ${levels.length} level curves`)
      for (const level of levels) {
        const pieces = levelCurve(f, VIEW, level, 96)
        assert.ok(pieces.length > 0, `level ${level} of ${JSON.stringify(spec)}`)
        for (const [x1, y1, x2, y2] of pieces) {
          for (const [x, y] of [[x1, y1], [x2, y2]]) {
            // Every end is inside the view, and off the true curve by less than a cell's curvature allows.
            assert.ok(x >= -3 - 1e-9 && x <= 3 + 1e-9 && y >= -3 - 1e-9 && y <= 3 + 1e-9)
            close(f.value(x, y), level, 2e-3 * (stats.high - stats.low), `f on the level curve ${level} of ${JSON.stringify(spec)}`)
          }
        }
      }
    }
  })

  test('are crossed by the gradient at a right angle', () => {
    for (const spec of SURFACES) {
      const f = surfaceOf(spec)
      const stats = surfaceStats(f, VIEW)
      let worst = 0
      let measured = 0
      for (const level of levelValues(stats.low, stats.high))
        for (const [x1, y1, x2, y2] of levelCurve(f, VIEW, level, 160)) {
          const along = Math.hypot(x2 - x1, y2 - y1)
          const g = gradientAt(f, (x1 + x2) / 2, (y1 + y2) / 2)
          // Skip the slivers a grid cell's corner cuts, and the neighbourhood of a critical point, where "direction" means little.
          if (along < 0.02 || g.length < 0.05 * stats.steepest) continue
          worst = Math.max(worst, Math.abs(g.gx * (x2 - x1) + g.gy * (y2 - y1)) / (g.length * along))
          measured++
        }
      assert.ok(measured > 100, `${JSON.stringify(spec)}: ${measured} pieces measured`)
      assert.ok(worst < 0.09, `${JSON.stringify(spec)}: a piece of level curve is ${(Math.acos(worst) * 180) / Math.PI} degrees from the gradient`)
    }
  })

  test('for a bowl are the circles they should be', () => {
    const bowl = surfaceOf({ kind: 'quadratic', a: 1, b: 1 })
    for (const level of [1, 2.25, 4, 6.25]) for (const [x1, y1, x2, y2] of levelCurve(bowl, VIEW, level, 96)) {
      close(Math.hypot(x1, y1), Math.sqrt(level), 1.5e-3, `radius at level ${level}`)
      close(Math.hypot(x2, y2), Math.sqrt(level), 1.5e-3, `radius at level ${level}`)
    }
    // A saddle's zero level is its two diagonals: the curve crosses itself, and no piece is lost at the crossing.
    const saddle = surfaceOf({ kind: 'quadratic', a: 1, b: -1 })
    const zero = levelCurve(saddle, VIEW, 0, 97)
    assert.ok(zero.length > 150)
    for (const [x1, y1, x2, y2] of zero) for (const [x, y] of [[x1, y1], [x2, y2]]) close(Math.abs(x), Math.abs(y), 1e-9, 'on a diagonal')
  })

  test('their values are round, evenly spaced, and strictly inside the range', () => {
    assert.deepEqual(levelValues(0, 18), [2, 4, 6, 8, 10, 12, 14, 16])
    assert.deepEqual(levelValues(-9, 9), [-8, -6, -4, -2, 0, 2, 4, 6, 8])
    assert.deepEqual(levelValues(0, 2), [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8])
    assert.deepEqual(levelValues(3, 3), [])
    const stats = surfaceStats(surfaceOf({ kind: 'quadratic', a: 1, b: 1 }), VIEW)
    assert.deepEqual([stats.low, stats.high], [0, 18])
    close(stats.steepest, Math.hypot(6, 6), 1e-12)
  })
})

describe('the arrow', () => {
  test('is the gradient at a round scale that keeps the longest one inside half the view', () => {
    assert.equal(arrowScale(Math.hypot(6, 6), VIEW), 0.25)
    assert.equal(arrowScale(3, VIEW), 1)
    assert.equal(arrowScale(2.9, { x: [-3, 3], y: [-1.5, 1.5] }), 0.5)
    assert.equal(arrowScale(0.8, VIEW), 2.5)
    assert.equal(arrowScale(400, VIEW), 0.005)
    for (const steepest of [0.003, 0.4, 1, 7, 55, 9000]) {
      const scale = arrowScale(steepest, VIEW)
      assert.ok(scale * steepest <= 3 + 1e-12, 'the longest arrow fits')
      assert.ok(scale * steepest > 1.5 - 1e-12, 'and is not needlessly small: the next round scale up would not fit')
    }
    assert.equal(arrowScaleWords(1), 'at its true length')
    assert.equal(arrowScaleWords(0.25), 'at a quarter of its length')
    assert.equal(arrowScaleWords(0.5), 'at half of its length')
    assert.equal(arrowScaleWords(2.5), 'at 2.5 times its length')
    assert.equal(arrowScaleWords(0.005), 'at 0.005 of its length')
  })
})

describe('the figure’s specification and state', () => {
  test('a function with nothing to show, or a view the axes can’t share, is refused with its reason', () => {
    assert.equal(check(SPEC), null)
    assert.match(check({ ...SPEC, function: { kind: 'quadratic', a: 0, b: 0 } })!, /every coefficient is 0/)
    assert.match(check({ ...SPEC, function: { kind: 'hill', height: 0, width: 1 } })!, /height 0 is flat/)
    assert.match(check({ ...SPEC, function: { kind: 'waves', amplitude: 0 } })!, /amplitude 0 are flat/)
    assert.match(check({ ...SPEC, view: { x: [3, -3], y: [-3, 3] } })!, /lower end to its higher end/)
    assert.match(check({ ...SPEC, view: { x: [-10, 10], y: [-1, 1] } })!, /more than twice the other/)
    assert.match(check({ ...SPEC, point: { x: 5, y: 0 } })!, /outside the view/)
    assert.match(check({ ...SPEC, point: { x: 1.23456, y: 0 } })!, /at most three decimals/)
    assert.match(check({ ...SPEC, view: { x: [-50, 50], y: [-50, 50] }, point: { x: 1.234, y: 0 } })!, /too many decimals for a view this wide/)
    assert.match(check({ ...SPEC, controls: ['point', 'point'] })!, /same control twice/)
    // A hill so far away that the whole view is flat ground has no gradient to show.
    assert.match(check({ ...SPEC, function: { kind: 'hill', height: 1, width: 0.3, cx: 20, cy: 20 } })!, /flat over the whole view/)
    const read = (change: Record<string, unknown>) => readFigure(JSON.stringify({ ...SPEC, ...change }))
    assert.ok(read({}).ok)
    for (const bad of [
      { function: { kind: 'cubic', a: 1 } },
      { function: { kind: 'quadratic', a: 1 } },
      { function: { kind: 'quadratic', a: 1, b: 1, f: 'x*y' } },
      { function: { kind: 'quadratic', a: 99, b: 1 } },
      { function: { kind: 'hill', height: 1, width: 0 } },
      { function: 'x^2 + y^2' },
      { view: { x: [-3, 3] } },
      { view: { x: [-3, 3, 5], y: [-3, 3] } },
      { point: { x: 1 } },
      { show: { curves: 'yes' } },
      { controls: ['rotate'] },
      { expression: 'Math.sin(x)' },
    ])
      assert.ok(!read(bad).ok, JSON.stringify(bad))
  })

  test('the point moves on a simple grid, and a state from outside is put on it, inside the view', () => {
    assert.equal(pointDecimals(SPEC), 1)
    assert.equal(pointStep(SPEC), 0.1)
    assert.deepEqual(pointRange(SPEC, 'x'), [-3, 3])
    assert.deepEqual(initial(SPEC), { x: 1.5, y: 1, curves: true, field: false, ...FROM_ABOVE })
    assert.deepEqual(clamp(SPEC, { x: 99, y: -0.123456, curves: false, field: true }), { x: 3, y: -0.1, curves: false, field: true, ...FROM_ABOVE })
    assert.deepEqual(clamp(SPEC, { x: 'left', y: NaN, curves: 0, field: 'yes' }), { x: 1.5, y: 1, curves: true, field: false, ...FROM_ABOVE })
    assert.ok(Object.is(clamp(SPEC, { x: -0.04, y: 0 }).x, 0), 'never a negative zero')
    for (const junk of [null, undefined, 'state', 3, [], [1, 2]]) assert.deepEqual(clamp(SPEC, junk), initial(SPEC))
    // A view that doesn't start on the grid: the point still only takes positions it can be written at.
    const odd = { ...SPEC, view: { x: [-2.75, 3.3] as [number, number], y: [-3, 3] as [number, number] }, point: { x: 0.5, y: 0 } }
    assert.deepEqual(pointRange(odd, 'x'), [-2.7, 3.3])
    assert.deepEqual(clamp(odd, { x: -99, y: 0 }).x, -2.7)
    // An opening point written to two decimals makes the grid that fine.
    assert.equal(pointStep({ ...SPEC, point: { x: 0.25, y: 1 } }), 0.01)
    // What the specification doesn't offer can't be changed from outside.
    const still = { ...SPEC, controls: [] as GradientSpec['controls'], show: { field: true } }
    assert.deepEqual(clamp(still, { x: 0, y: 0, curves: false, field: false }), { x: 1.5, y: 1, curves: true, field: true, ...FROM_ABOVE })
  })

  test('the same figure opens as a surface when asked, and the view the browser sends is brought inside what a view can be', () => {
    assert.deepEqual(initial({ ...SPEC, show: { surface: true, plane: true } }), { x: 1.5, y: 1, curves: true, field: false, surface: true, plane: true, az: VIEW_START.az, el: VIEW_START.el })
    // Switching views and turning the surface are always the student's: they change how the function is seen, not what is shown.
    const still = { ...SPEC, controls: [] as GradientSpec['controls'] }
    const turned = clamp(still, { x: 0, y: 0, surface: true, plane: true, az: 1.25, el: 0.9 })
    assert.deepEqual(turned, { x: 1.5, y: 1, curves: true, field: false, surface: true, plane: true, az: 1.25, el: 0.9 })
    // A turn is kept within half a turn either way, a tilt within its limits, both to three decimals.
    assert.equal(clamp(SPEC, { az: 7 }).az, Number((7 - 2 * Math.PI).toFixed(3)))
    assert.equal(clamp(SPEC, { az: -40.123456 }).az, Number(Math.atan2(Math.sin(-40.123456), Math.cos(-40.123456)).toFixed(3)))
    assert.deepEqual([clamp(SPEC, { el: -3 }).el, clamp(SPEC, { el: 0 }).el, clamp(SPEC, { el: 9 }).el, clamp(SPEC, { el: 0.123456 + 0.2 }).el], [TILT[0], TILT[0], TILT[1], 0.323])
    for (const junk of ['1', NaN, Infinity, null, {}, [1]]) {
      const state = clamp(SPEC, { az: junk, el: junk, surface: junk, plane: junk })
      assert.deepEqual([state.az, state.el, state.surface, state.plane], [VIEW_START.az, VIEW_START.el, false, false])
    }
    // What is inherited is not the state's own: only its own fields are read.
    const inherited = Object.create({ surface: true, plane: true, az: 2, el: 1 })
    assert.deepEqual(clamp(SPEC, inherited), initial(SPEC))
    // The specification takes the two new switches and nothing else there.
    const text = (show: unknown) => `:::figure\n${JSON.stringify({ ...SPEC, show })}\n:::`
    const read = (show: unknown) => {
      const block = parseSection('s1', text(show)).find((b) => b.type === 'figure')
      assert.ok(block && block.type === 'figure')
      return readFigure(block.raw, block.open)
    }
    assert.ok(read({ surface: true, plane: true }).ok)
    assert.ok(read({ curves: false, surface: true }).ok)
    assert.ok(!read({ surface: 'yes' }).ok)
    assert.ok(!read({ surface: true, turn: 1 }).ok)
  })

  test('in words, the surface view says where the gradient lives and what the level plane cuts', () => {
    const above = words(SPEC, initial(SPEC))
    const surface: GradientState = { ...initial(SPEC), surface: true }
    assert.ok(!/surface standing|level plane|no height of its own/.test(above))
    assert.match(words(SPEC, surface), /It is drawn as a surface standing over the \(x, y\) plane, with that plane drawn below it\. The point is at \(1\.5, 1\), where f = 3\.25\./)
    assert.match(words(SPEC, surface), /The arrow lies in the \(x, y\) plane: the gradient is a direction to move in that plane and has no height of its own\.$/)
    assert.match(words(SPEC, { ...surface, plane: true }), /A level plane at height 3\.25 cuts the surface along the level curve through the point\.$/)
    // The plane is the surface view's: from above it is not mentioned, and neither is the view's turn.
    assert.equal(words(SPEC, { ...initial(SPEC), plane: true, az: 2 }), above)
    assert.equal(words(SPEC, { ...surface, az: 2, el: 1 }), words(SPEC, surface))
    // At a critical point there is no arrow to place.
    assert.ok(!/The arrow lies/.test(words(SPEC, { ...surface, x: 0, y: 0 })))
  })

  test('its description gives the numbers the figure computes, and says when there is no direction to give', () => {
    assert.equal(
      words(SPEC, initial(SPEC)),
      'The function f(x, y) = x² + y², shown for x from -3 to 3 and y from -3 to 3, with its level curves. The point is at (1.5, 1), where f = 3.25. The gradient there is (3, 2), of length 3.606: it points up and to the right, the direction in which f increases fastest, at right angles to the level curve through the point.',
    )
    assert.match(words(SPEC, { ...FROM_ABOVE, x: 0, y: 0, curves: false, field: true }), /with its gradient drawn as a field of arrows\. The point is at \(0, 0\), where f = 0\. The gradient there is \(0, 0\): the surface is flat at that point, a critical point, and no direction is uphill\.$/)
    assert.match(words(SPEC, { ...FROM_ABOVE, x: -2, y: 0, curves: true, field: true }), /with its level curves and its gradient drawn as a field of arrows\..*The gradient there is \(-4, 0\), of length 4: it points straight to the left/)
    assert.match(words(SPEC, { ...FROM_ABOVE, x: 0, y: -1, curves: true, field: false }), /it points straight down/)
    const f = Object.fromEntries(facts(SPEC).map((x) => [x.name, x.value]))
    assert.deepEqual([f['x of the point'], f['y of the point'], f['f at the point'], f['x component of the gradient'], f['y component of the gradient']], [1.5, 1, 3.25, 3, 2])
    close(f['length of the gradient'], Math.sqrt(13), 1e-12)
  })

  test('the gallery’s lesson text says what its figures compute', () => {
    const figure = parseSection('gradient', GRADIENT.text).find((b) => b.type === 'figure')
    assert.ok(figure?.type === 'figure')
    const read = readFigure(figure.raw)
    assert.ok(read.ok && read.spec.type === 'gradient_field')
    const surface = surfaceOf(read.spec.function)
    // "at the point (1.5, 1) that is (3, 2)" ... "its length ... 3.606; twice as far out, at (3, 2), it is 7.211"
    assert.deepEqual([read.spec.point.x, read.spec.point.y], [1.5, 1])
    assert.deepEqual(surface.gradient(1.5, 1), [3, 2])
    assert.ok(GRADIENT.text.includes(gradientAt(surface, 1.5, 1).length.toFixed(3)))
    assert.ok(GRADIENT.text.includes(gradientAt(surface, 3, 2).length.toFixed(3)))
    assert.deepEqual(clamp(read.spec, { x: 3, y: 2, curves: true, field: false }), { x: 3, y: 2, curves: true, field: false, ...FROM_ABOVE })
    assert.equal(gradientAt(surface, 0, 0).length, 0)
    // The other specifications of the gallery are valid figures too.
    for (const sample of VARIANTS) {
      const block = parseSection(sample.id, sample.text).find((b) => b.type === 'figure')
      assert.ok(block?.type === 'figure', sample.id)
      const variant = readFigure(block.raw)
      assert.ok(variant.ok, `${sample.id}: ${variant.ok ? '' : variant.message}`)
    }
  })
})
