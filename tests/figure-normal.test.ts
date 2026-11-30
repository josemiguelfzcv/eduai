import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { NORMAL } from '../app/dev/figures/samples'
import { readFigure } from '../app/lib/figures/registry'
import {
  erfc,
  intervalDecimals,
  intervalProbability,
  intervalStep,
  normalCdf,
  normalCeiling,
  normalDistribution,
  normalPdf,
  normalVariable,
  normalWindow,
  shownProbability,
  withinSds,
  type NormalSpec,
  type NormalState,
} from '../app/lib/figures/normal'
import { parseSection } from '../app/lib/written-lesson'

// The normal distribution's contract: the curve is the normal density, the shaded probability is the integral of
// that same curve, and every number the figure writes is one of those. A figure that looks right and computes
// something else is a failed figure, so each claim is checked against mathematics worked out another way.

const SPEC: NormalSpec = {
  type: 'normal_distribution',
  v: 1,
  title: 'The normal curve',
  goal: 'See what the mean and the standard deviation do.',
  mean: { value: 0, min: -3, max: 3, step: 0.5 },
  sd: { value: 1, min: 0.5, max: 2.5, step: 0.25 },
  interval: { from: -1, to: 1 },
  controls: ['mean', 'sd', 'interval'],
}
const { initial, clamp, describe: words, check, facts } = normalDistribution

/** Simpson's rule: the area under f from a to b, worked out from the curve alone. */
function area(f: (x: number) => number, a: number, b: number, n = 4000) {
  const h = (b - a) / n
  let sum = f(a) + f(b)
  for (let i = 1; i < n; i++) sum += f(a + i * h) * (i % 2 ? 4 : 2)
  return (sum * h) / 3
}
const close = (actual: number, expected: number, tolerance: number, what = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} is not within ${tolerance} of ${expected}`)

const PARAMETERS: [number, number][] = [
  [0, 1],
  [0, 0.25],
  [3, 0.5],
  [-2.5, 2.5],
  [100, 15],
  [0.001, 0.01],
]

describe('the normal density', () => {
  test('is the formula: its height at the mean, one and two standard deviations out', () => {
    for (const [mean, sd] of PARAMETERS) {
      const peak = 1 / (sd * Math.sqrt(2 * Math.PI))
      close(normalPdf(mean, mean, sd), peak, peak * 1e-14, 'peak')
      close(normalPdf(mean + sd, mean, sd), peak * Math.exp(-0.5), peak * 1e-14, 'one sd')
      close(normalPdf(mean - 2 * sd, mean, sd), peak * Math.exp(-2), peak * 1e-14, 'two sd')
    }
    close(normalPdf(0, 0, 1), 0.3989422804014327, 1e-15)
    close(normalPdf(1.2, 0, 1), 0.19418605498321295, 1e-15)
  })

  test('is symmetric about the mean and highest there', () => {
    for (const [mean, sd] of PARAMETERS)
      for (const d of [0.1, 0.5, 1, 2.3, 4]) {
        close(normalPdf(mean + d * sd, mean, sd), normalPdf(mean - d * sd, mean, sd), 1e-13 / sd, 'symmetry')
        assert.ok(normalPdf(mean + d * sd, mean, sd) < normalPdf(mean, mean, sd))
      }
  })

  test('has total area 1, whatever the mean and the standard deviation', () => {
    for (const [mean, sd] of PARAMETERS) close(area((x) => normalPdf(x, mean, sd), mean - 10 * sd, mean + 10 * sd), 1, 1e-10, `area for sd ${sd}`)
  })

  test('is a height, not a probability: it goes above 1 when the curve is narrow, and the area is still 1', () => {
    assert.ok(normalPdf(0, 0, 0.25) > 1.59)
    close(area((x) => normalPdf(x, 0, 0.25), -3, 3), 1, 1e-10)
  })
})

describe('probabilities', () => {
  test('the error function agrees with the C library’s, to 13 digits, across its whole range', () => {
    // Reference values from an independent implementation (the C library's erfc, through Python's math.erfc).
    const known: [number, number][] = [
      [0, 1.0],
      [0.1, 0.8875370839817152],
      [0.25, 0.7236736098317631],
      [0.5, 0.4795001221869535],
      [0.75, 0.28884436634648486],
      [1, 0.15729920705028513],
      [1.25, 0.07709987174354177],
      [1.5, 0.033894853524689274],
      [1.55, 0.028377266737987458],
      [1.75, 0.013328328780817555],
      [2, 0.004677734981047265],
      [2.25, 0.0014627165866811518],
      [2.5, 0.0004069520174449589],
      [3, 2.2090496998585438e-05],
      [3.5, 7.430983723414128e-07],
      [4, 1.541725790028002e-08],
      [5, 1.5374597944280351e-12],
      [6, 2.1519736712498916e-17],
      [8, 1.1224297172982928e-29],
      [10, 2.088487583762545e-45],
    ]
    for (const [x, value] of known) {
      close(erfc(x), value, value * 1e-13, `erfc(${x})`)
      close(erfc(-x), 2 - value, 1e-15, `erfc(${-x})`)
    }
  })

  test('the cumulative distribution has its textbook values', () => {
    const table: [number, number][] = [
      [0, 0.5],
      [0.5, 0.6914624612740131],
      [1, 0.8413447460685429],
      [1.2, 0.8849303297782917],
      [1.645, 0.9500150944608786],
      [1.96, 0.9750021048517795],
      [2, 0.9772498680518208],
      [2.5758, 0.9949995762622214],
      [3, 0.9986501019683699],
    ]
    for (const [z, p] of table) {
      close(normalCdf(z, 0, 1), p, 1e-14, `cdf(${z})`)
      close(normalCdf(-z, 0, 1), 1 - p, 1e-14, `cdf(${-z})`)
      // The same probability on any scale: only the number of standard deviations matters.
      close(normalCdf(100 + 15 * z, 100, 15), p, 1e-13)
    }
    close(normalCdf(-6, 0, 1), 9.865876450377012e-10, 1e-22)
  })

  test('it never decreases, and runs from 0 to 1', () => {
    let last = 0
    for (let z = -9; z <= 9; z += 0.01) {
      const p = normalCdf(z, 0, 1)
      assert.ok(p >= last && p >= 0 && p <= 1, `at ${z}`)
      last = p
    }
  })

  test('the shaded probability is the area under the very curve that is drawn', () => {
    // The figure draws normalPdf and writes intervalProbability; integrating the first must give the second.
    let s = 12345
    const random = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff)
    for (let n = 0; n < 300; n++) {
      const mean = (random() - 0.5) * 8
      const sd = 0.25 + random() * 3
      const a = mean + (random() - 0.5) * 8 * sd
      const b = a + random() * 6 * sd
      close(intervalProbability(mean, sd, a, b), area((x) => normalPdf(x, mean, sd), a, b), 2e-10, `P(${a} to ${b})`)
    }
  })

  test('one, two and three standard deviations hold 68.27%, 95.45% and 99.73%, for every mean and spread', () => {
    for (const [mean, sd] of PARAMETERS) {
      close(intervalProbability(mean, sd, mean - sd, mean + sd), 0.6826894921370859, 1e-11)
      close(intervalProbability(mean, sd, mean - 2 * sd, mean + 2 * sd), 0.9544997361036416, 1e-11)
      close(intervalProbability(mean, sd, mean - 3 * sd, mean + 3 * sd), 0.9973002039367398, 1e-11)
    }
  })

  test('an end left open reaches to infinity on that side, and a single point has probability 0', () => {
    close(intervalProbability(0, 1, null, 1.96), 0.9750021048517795, 1e-11)
    close(intervalProbability(0, 1, 1.96, null), 0.024997895148220484, 1e-11)
    assert.equal(intervalProbability(0, 1, null, null), 1)
    assert.equal(intervalProbability(0, 1, 0.7, 0.7), 0)
    // Two halves make the whole, and an interval is the difference of two tails.
    close(intervalProbability(2, 3, null, 2.5) + intervalProbability(2, 3, 2.5, null), 1, 1e-12)
    close(intervalProbability(2, 3, -1, 4), normalCdf(4, 2, 3) - normalCdf(-1, 2, 3), 1e-15)
  })

  test('a probability is never written as a flat 0 or 1 unless it is one', () => {
    assert.deepEqual(shownProbability(0.6826894921370859), { sign: '=', value: '0.6827' })
    assert.deepEqual(shownProbability(0.00004), { sign: '<', value: '0.0001' })
    assert.deepEqual(shownProbability(0.99996), { sign: '>', value: '0.9999' })
    assert.deepEqual(shownProbability(0), { sign: '=', value: '0' })
    assert.deepEqual(shownProbability(1), { sign: '=', value: '1' })
    assert.deepEqual(shownProbability(0.00005), { sign: '=', value: '0.0001' })
    assert.deepEqual(shownProbability(0.5), { sign: '=', value: '0.5000' })
  })
})

describe('the figure’s state', () => {
  test('it opens where the specification says', () => {
    assert.deepEqual(initial(SPEC), { mean: 0, sd: 1, from: -1, to: 1 })
    assert.deepEqual(initial({ ...SPEC, interval: { from: null, to: 1.5 } }), { mean: 0, sd: 1, from: null, to: 1.5 })
    // An interval the student may move, with none given, opens one standard deviation either side of the mean.
    assert.deepEqual(initial({ ...SPEC, interval: undefined, mean: { value: 2, min: 0, max: 4, step: 0.5 } }), { mean: 2, sd: 1, from: 1, to: 3 })
    assert.deepEqual(initial({ ...SPEC, interval: undefined, controls: ['mean'] }), { mean: 0, sd: 1, from: null, to: null })
  })

  test('the opening state is one clamp leaves alone, for every way of writing the specification', () => {
    const variants: Partial<NormalSpec>[] = [
      {},
      { controls: [] },
      { controls: ['interval'] },
      { interval: undefined },
      { interval: { from: null, to: 2 } },
      { interval: { from: -0.25, to: null } },
      { mean: { value: 100, min: 85, max: 115, step: 5 }, sd: { value: 15, min: 10, max: 20, step: 2.5 }, interval: { from: 85, to: 115 } },
      { mean: { value: 0.3, min: 0.1, max: 0.5, step: 0.05 }, sd: { value: 0.125, min: 0.075, max: 0.2, step: 0.025 }, interval: undefined },
    ]
    for (const v of variants) {
      const spec = { ...SPEC, ...v }
      assert.equal(check(spec), null)
      assert.deepEqual(clamp(spec, initial(spec)), initial(spec))
    }
  })

  test('interval ends stay inside what the figure shows, in order, and as exact as they are written', () => {
    const w = normalWindow(SPEC)
    assert.deepEqual(clamp(SPEC, { mean: 0, sd: 1, from: -99, to: 99 }), { mean: 0, sd: 1, from: w.from, to: w.to })
    assert.deepEqual(clamp(SPEC, { mean: 0, sd: 1, from: 2, to: -2 }), { mean: 0, sd: 1, from: -2, to: 2 })
    assert.deepEqual(clamp(SPEC, { mean: 0, sd: 1, from: -1.23456, to: 0.98765 }), { mean: 0, sd: 1, from: -1.23, to: 0.99 })
    assert.deepEqual(clamp(SPEC, { mean: 0, sd: 1, from: -0.0001, to: 1 }), { mean: 0, sd: 1, from: 0, to: 1 })
    assert.ok(Object.is(clamp(SPEC, { mean: 0, sd: 1, from: -0.0001, to: 1 }).from, 0), 'never a negative zero')
    // An end that opens unbounded can't be given a value from outside, and a bounded one can't be removed.
    const oneSided = { ...SPEC, interval: { from: null, to: 1 } }
    assert.deepEqual(clamp(oneSided, { mean: 0, sd: 1, from: -2, to: null }), { mean: 0, sd: 1, from: null, to: 1 })
  })

  test('the axes never move, and they hold everything the student can reach', () => {
    const w = normalWindow(SPEC)
    assert.deepEqual(w, { from: -5.5, to: 5.5 })
    // The whole mean range with two opening standard deviations to spare, and the opening interval.
    assert.ok(w.from <= SPEC.mean.min - 2 * SPEC.sd.value && w.to >= SPEC.mean.max + 2 * SPEC.sd.value)
    const far = normalWindow({ ...SPEC, interval: { from: -1, to: 7 } })
    assert.ok(far.to > 7 && far.from === -far.to)
    assert.equal(intervalStep(SPEC), 0.1)
    assert.equal(intervalDecimals(SPEC), 2)
  })

  test('the curve never leaves the frame, and the density axis only moves for a curve narrower than it was drawn for', () => {
    const ceilings = new Set<number>()
    for (let sd = SPEC.sd.min; sd <= SPEC.sd.max + 1e-9; sd += SPEC.sd.step) {
      const state: NormalState = { mean: 0, sd, from: -1, to: 1 }
      const top = normalCeiling(SPEC, state)
      assert.ok(top >= 1.1 * normalPdf(0, 0, sd), `the peak at sd ${sd} fits under ${top}`)
      ceilings.add(top)
    }
    assert.deepEqual([...ceilings], [1], 'one axis for the whole range of this figure')
    // A range that reaches far below the opening spread: the axis holds still down to half of it, then grows.
    const deep = { ...SPEC, sd: { value: 1, min: 0.25, max: 2.5, step: 0.25 } }
    assert.equal(normalCeiling(deep, { mean: 0, sd: 2.5, from: -1, to: 1 }), normalCeiling(deep, { mean: 0, sd: 0.5, from: -1, to: 1 }))
    assert.ok(normalCeiling(deep, { mean: 0, sd: 0.25, from: -1, to: 1 }) >= 1.1 * normalPdf(0, 0, 0.25))
    // With the spread fixed, the opening curve fills the frame.
    assert.equal(normalCeiling({ ...SPEC, controls: ['mean'] }, { mean: 0, sd: 1, from: -1, to: 1 }), 0.5)
  })

  test('"within k standard deviations" is exactly that, or nothing when the figure does not reach so far', () => {
    assert.deepEqual(withinSds(SPEC, { mean: 0, sd: 1, from: 0, to: 0 }, 1), { from: -1, to: 1 })
    assert.deepEqual(withinSds(SPEC, { mean: 0.5, sd: 1.25, from: 0, to: 0 }, 2), { from: -2, to: 3 })
    assert.deepEqual(withinSds(SPEC, { mean: -1, sd: 0.75, from: 0, to: 0 }, 3), { from: -3.25, to: 1.25 })
    assert.equal(withinSds(SPEC, { mean: 0, sd: 2.5, from: 0, to: 0 }, 3), null)
    assert.equal(withinSds(SPEC, { mean: 3, sd: 1, from: 0, to: 0 }, 3), null)
    // Whatever it returns survives the clamp untouched, so the figure really shades k standard deviations.
    for (let mean = SPEC.mean.min; mean <= SPEC.mean.max; mean += SPEC.mean.step)
      for (let sd = SPEC.sd.min; sd <= SPEC.sd.max; sd += SPEC.sd.step)
        for (const k of [1, 2, 3]) {
          const ends = withinSds(SPEC, { mean, sd, from: 0, to: 0 }, k)
          if (!ends) continue
          const kept = clamp(SPEC, { mean, sd, ...ends })
          assert.deepEqual({ from: kept.from, to: kept.to }, ends)
          const expected = [0.6826894921370859, 0.9544997361036416, 0.9973002039367398][k - 1]
          close(intervalProbability(kept.mean, kept.sd, kept.from, kept.to), expected, 1e-11, `k=${k} at mean ${mean}, sd ${sd}`)
        }
  })

  test('the variable is one symbol, written as the lesson writes it', () => {
    assert.equal(normalVariable(SPEC), 'X')
    assert.equal(normalVariable({ variable: 'Z' }), 'Z')
    assert.equal(normalVariable({ variable: '$\\bar{X}$' }), '\\bar{X}')
    assert.equal(normalVariable({ variable: '\\hat{p}' }), '\\hat{p}')
    assert.equal(normalVariable({ variable: '$X_1$' }), 'X_1')
    const read = (variable: string) => readFigure(JSON.stringify({ ...SPEC, variable }))
    for (const good of ['Z', '$\\bar{X}$', 'X_{12}', '$\\tilde{Y}_n$']) assert.ok(read(good).ok, good)
    for (const bad of ['', 'XY', 'X + Y', '\\frac{1}{2}', '$X', '\\href{javascript:alert(1)}{X}', '<b>X</b>', 'X}{']) assert.ok(!read(bad).ok, bad)
  })
})

describe('what the figure says', () => {
  test('its description states the numbers it computed, and nothing else', () => {
    assert.equal(
      words(SPEC, initial(SPEC)),
      'A normal distribution with mean 0 and standard deviation 1. The density curve peaks at 0, where it is 0.399 high. The shaded area covers from -1 to 1: probability 0.6827.',
    )
    assert.equal(
      words(SPEC, { mean: 1.5, sd: 0.5, from: null, to: 2 }),
      'A normal distribution with mean 1.5 and standard deviation 0.5 (it opened with mean 0 and standard deviation 1). The density curve peaks at 1.5, where it is 0.798 high. The shaded area covers everything up to 2: probability 0.8413.',
    )
    const narrow = { ...SPEC, sd: { value: 0.25, min: 0.25, max: 1, step: 0.25 }, interval: undefined, controls: [] as NormalSpec['controls'] }
    assert.equal(
      words(narrow, initial(narrow)),
      'A normal distribution with mean 0 and standard deviation 0.25. The density curve peaks at 0, where it is 1.596 high. That is above 1: a density is a height, not a probability; probabilities are areas under the curve.',
    )
    assert.match(words(SPEC, { mean: 3, sd: 0.5, from: -5, to: 5 }), /probability above 0\.9999\.$/)
    assert.match(words(SPEC, { mean: 3, sd: 0.5, from: -5.5, to: -5 }), /probability below 0\.0001\.$/)
    assert.match(words(SPEC, { mean: 0, sd: 1, from: 1, to: 1 }), /from 1 to 1: probability 0\.$/)
  })

  test('the numbers a lesson should agree with are the ones the figure opens with', () => {
    const f = Object.fromEntries(facts(SPEC).map((x) => [x.name, x.value]))
    assert.equal(f.mean, 0)
    assert.equal(f['standard deviation'], 1)
    assert.equal(f['interval from'], -1)
    assert.equal(f['interval to'], 1)
    close(f['probability of the shaded interval'], 0.6826894921370859, 1e-12)
    assert.deepEqual(facts({ ...SPEC, interval: undefined, controls: [] }).map((x) => x.name), ['mean', 'standard deviation'])
  })

  test('the gallery’s lesson text says what its figure computes', () => {
    const figure = parseSection('normal', NORMAL.text).find((b) => b.type === 'figure')
    assert.ok(figure?.type === 'figure')
    const read = readFigure(figure.raw)
    assert.ok(read.ok && read.spec.type === 'normal_distribution')
    const spec = read.spec
    const start = initial(spec)
    // "the area between -1 and 1 falls from about 0.6827 to about 0.3829" when sigma goes from 1 to 2.
    assert.deepEqual([start.mean, start.sd, start.from, start.to], [0, 1, -1, 1])
    assert.ok(NORMAL.text.includes(intervalProbability(0, 1, -1, 1).toFixed(4)))
    assert.ok(NORMAL.text.includes(intervalProbability(0, 2, -1, 1).toFixed(4)))
    // "at sigma = 2 it is half as high as at sigma = 1"
    close(normalPdf(0, 0, 2) / normalPdf(0, 0, 1), 0.5, 1e-15)
    // And sigma = 2 is a value the student can actually set.
    assert.equal(clamp(spec, { ...start, sd: 2 }).sd, 2)
  })
})
