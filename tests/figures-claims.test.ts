import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { FIGURE_SECTIONS } from '../bench/figures/canned'
import { figureClaims, plainMath, statedFacts, type FigureClaim } from '../app/lib/figures/claims'
import type { FigureSpec } from '../app/lib/figures/registry'
import { checkSection, drawnFigures, FIGURE_FOLLOW_WORDS, FIGURE_SETUP_WORDS, figureMoves, figurePlace, saidIn, type SectionExpectation } from '../app/lib/lesson-checks'
import { parseSection } from '../app/lib/written-lesson'
import { figureLines } from './helpers/figure-lessons'

// What a section says about its figure, held against what the figure computes, and where the figure sits in the
// explanation. A figure's numbers come from trusted code; the text around it is a model's. Where the two can be
// compared without guessing, a disagreement prevents the section from being accepted until it is corrected.

const PARAMETERS = FIGURE_SECTIONS['normal-distribution']['The density and its two parameters']
const RULE = FIGURE_SECTIONS['normal-distribution']['How much lies near the mean']
const SEARCH = FIGURE_SECTIONS['binary-search-trees']['The ordering rule, and the search it allows']
const GRADIENT = FIGURE_SECTIONS['the-gradient']['Partial derivatives and the gradient']

const read = (text: string) => {
  const blocks = parseSection('s', text)
  const [figure] = drawnFigures(blocks)
  return { blocks, spec: figure.spec, id: figure.block.id, claims: figureClaims(figure.spec, saidIn(blocks)) }
}
const brief = (claims: FigureClaim[]) => claims.map((c) => `${c.what} = ${c.said}: ${c.verdict}`)
const expect: SectionExpectation = { id: 's', title: 'A section', kind: 'concept', minutes: 6, concepts: [], workedExample: false }
const figureWarnings = (text: string) => checkSection(text, expect).warnings.filter((w) => w.code.startsWith('figure-'))
const figureErrors = (text: string) => checkSection(text, expect).errors.filter((w) => w.code.startsWith('figure-'))
/** The specification of a section's figure, changed. */
const withSpec = (text: string, change: (spec: Record<string, unknown>) => void) => {
  const { lines, from, to } = figureLines(text)
  const spec = JSON.parse(lines.slice(from + 1, to).join('\n').replace(/\\\\/g, '\\\\\\\\').replace(/\\\\\\\\\\\\\\\\/g, '\\\\\\\\')) as Record<string, unknown>
  change(spec)
  return [...lines.slice(0, from + 1), JSON.stringify(spec), ...lines.slice(to)].join('\n')
}

describe('what the hand-written sections say about their figures is what the figures compute', () => {
  test('probability: the shaded area of the interval each figure opens with', () => {
    assert.deepEqual(brief(read(PARAMETERS).claims), ['P(-1 <= X <= 1) = 0.6827: agrees'])
    assert.deepEqual(brief(read(RULE).claims), ['P(60 <= X <= 80) = 0.6827: agrees'])
  })

  test('computer science: the comparisons of the search the figure opens with, and of another the student can run', () => {
    assert.deepEqual(brief(read(SEARCH).claims), ['comparisons to search for 60 = 3: agrees', 'comparisons to search for 65 = 3: agrees'])
  })

  test('multivariable calculus: the gradient and the value of f at the point the figure opens on', () => {
    assert.deepEqual(brief(read(GRADIENT).claims), ['the gradient at (1.5, 1) = (3, 2): agrees', 'f at (1.5, 1) = 3.25: agrees'])
  })

  test('and none of them draws a warning about its figure', () => {
    for (const text of [PARAMETERS, RULE, SEARCH, GRADIENT]) assert.deepEqual(figureWarnings(text), [])
  })

  test('the numbers each figure opens with are in its text: they are about the same example', () => {
    const stated = (text: string) => {
      const { blocks, spec } = read(text)
      return statedFacts(spec, saidIn(blocks)).map((f) => `${f.name}: ${f.stated}`)
    }
    assert.deepEqual(stated(RULE), ['mean: true', 'standard deviation: true', 'interval from: true', 'interval to: true', 'probability of the shaded interval: true'])
    assert.deepEqual(stated(SEARCH), ['root: true', 'number of keys: true', 'levels: true', 'value searched for: true', 'comparisons to finish the search: true', 'levels with the second insertion order: true'])
    // The gradient's length, the square root of 13, is not something that section states.
    assert.deepEqual(stated(GRADIENT), ['x of the point: true', 'f at the point: true', 'x component of the gradient: true', 'length of the gradient: false'])
    // With mean 0 and standard deviation 1, only the probability says anything: 0 and 1 are in every text.
    assert.deepEqual(stated(PARAMETERS), ['probability of the shaded interval: true'])
  })
})

describe('a text that says otherwise is caught', () => {
  test('a wrong area', () => {
    const wrong = RULE.replace('The shaded area from $60$ to $80$ is $0.6827$', 'The shaded area from $60$ to $80$ is $0.75$')
    assert.deepEqual(brief(read(wrong).claims), ['P(60 <= X <= 80) = 0.75: contradicts'])
    const result = checkSection(wrong, expect)
    assert.equal(result.ok, false, 'a checked contradiction cannot be accepted as finished teaching')
    assert.deepEqual(result.errors.filter((w) => w.code.startsWith('figure-')), [
      { code: 'figure-text-mismatch', message: 'The text says P(60 <= X <= 80) is 0.75; the figure computes 0.6827.' },
    ])
  })

  test('a wrong count of comparisons', () => {
    const wrong = SEARCH.replace('and found it: $3$ comparisons', 'and found it: $4$ comparisons')
    assert.deepEqual(brief(read(wrong).claims), ['comparisons to search for 60 = 4: contradicts', 'comparisons to search for 65 = 3: agrees'])
    assert.deepEqual(figureErrors(wrong), [
      { code: 'figure-text-mismatch', message: 'The text says comparisons to search for 60 is 4; the figure computes 3 (5 with the second insertion order).' },
    ])
    // Written as a word, and counted in the tree of the other insertion order, which the student can switch to.
    assert.deepEqual(brief(read(SEARCH.replace('and found it: $3$ comparisons', 'and found it: five comparisons')).claims).slice(0, 1), ['comparisons to search for 60 = 5: agrees'])
  })

  test('a wrong gradient, and a wrong height', () => {
    const wrong = GRADIENT.replace('\\nabla f(1.5,\\ 1) = (3,\\ 2)', '\\nabla f(1.5,\\ 1) = (3,\\ 1)').replace('f(1.5, 1) = 3.25', 'f(1.5, 1) = 2.5')
    assert.deepEqual(brief(read(wrong).claims), ['the gradient at (1.5, 1) = (3, 1): contradicts', 'f at (1.5, 1) = 2.5: contradicts'])
    assert.deepEqual(figureErrors(wrong).map((w) => w.message), [
      'The text says the gradient at (1.5, 1) is (3, 1); the figure computes (3, 2).',
      'The text says f at (1.5, 1) is 2.5; the figure computes 3.25.',
    ])
  })
})

describe('reading a claim without guessing', () => {
  const area = (written: string) => brief(read(RULE.replace('is $0.6827$. Reaching', `is $${written}$. Reaching`)).claims)

  test('a number rounded the usual ways agrees; one that isn’t a rounding of it doesn’t', () => {
    for (const written of ['0.6827', '0.683', '0.68', '0.7', '68\\%', '68.27\\%', '68.3\\%']) assert.match(area(written)[0], /: agrees$/, written)
    for (const written of ['0.69', '0.67', '0.6', '0.95', '70\\%', '0.6872']) assert.match(area(written)[0], /: contradicts$/, written)
  })

  test('a chain of equalities is read at its end, in a formula as in a sentence', () => {
    const chain = RULE.replace('Take exam scores', 'So $P(60 \\le X \\le 80) = \\Phi(1) - \\Phi(-1) \\approx 0.6827$. Take exam scores')
    assert.deepEqual(brief(read(chain).claims), ['P(60 <= X <= 80) = 0.6827: agrees'])
    const steps = GRADIENT.replace('\\nabla f(1.5,\\ 1) = (3,\\ 2)', '\\nabla f(1.5,\\ 1) = (2 \\cdot 1.5,\\ 2 \\cdot 1) = (3,\\ 2)').replace('f(1.5, 1) = 3.25', 'f(1.5, 1) = 1.5^2 + 1^2 = 3.25')
    assert.deepEqual(brief(read(steps).claims), ['the gradient at (1.5, 1) = (3, 2): agrees', 'f at (1.5, 1) = 3.25: agrees'])
  })

  test('what is not a claim about the figure is left alone', () => {
    // The standard normal, in a section whose figure shows scores around 70; a general formula; another function's
    // derivative in a direction; a count with no value searched for.
    const others = RULE.replace('Take exam scores', 'For the standard normal, $P(-1 \\le Z \\le 1) \\approx 0.5$ would be wrong. Take exam scores')
    assert.deepEqual(brief(read(others).claims), ['P(60 <= X <= 80) = 0.6827: agrees'])
    const directional = GRADIENT.replace('The figure shows this function', 'Along $\\mathbf{u}$, $D_{\\mathbf{u}} f(1.5, 1) = 3.6$. The figure shows this function')
    assert.deepEqual(brief(read(directional).claims), ['the gradient at (1.5, 1) = (3, 2): agrees', 'f at (1.5, 1) = 3.25: agrees'])
    const general = SEARCH.replace('Your lecture\'s tree', 'A search never takes more than 9 comparisons in a tree of nine levels. Your lecture\'s tree')
    assert.equal(read(general).claims.length, 2)
  })

  test('another configuration is counted when it agrees, and not held against the text when it doesn’t', () => {
    // The figure lets the student move the interval: 50 to 90 is two standard deviations either side.
    const wider = RULE.replace('Take exam scores', 'Later you will find that the area from $50$ to $90$ is $0.9545$. Take exam scores')
    assert.deepEqual(brief(read(wider).claims), ['P(50 <= X <= 90) = 0.9545: agrees', 'P(60 <= X <= 80) = 0.6827: agrees'])
    // Said of some other curve, perhaps: not this figure's opening interval, so nothing is concluded.
    const other = RULE.replace('Take exam scores', 'For a narrower curve the area from $65$ to $75$ is $0.6827$. Take exam scores')
    assert.deepEqual(brief(read(other).claims), ['P(60 <= X <= 80) = 0.6827: agrees'])
    // Another point of the same bowl agrees; another function at another point is not this figure's business.
    const points = GRADIENT.replace('The figure shows this function', 'Likewise $\\nabla f(2, 0) = (4, 0)$, while for another function one might have $\\nabla f(0, 2) = (5, 5)$. The figure shows this function')
    assert.deepEqual(brief(read(points).claims), ['the gradient at (1.5, 1) = (3, 2): agrees', 'the gradient at (2, 0) = (4, 0): agrees', 'f at (1.5, 1) = 3.25: agrees'])
  })

  test('the opening interval may be spoken of after the student has moved the curve, if the figure lets them', () => {
    const narrower = 'Make the curve narrower, with a standard deviation of $5$, and the area from $60$ to $80$ is $0.9545$.'
    // In this figure only the interval moves: the curve can never be that narrow.
    assert.match(brief(read(RULE.replace('Notice what did not matter', `${narrower} Notice what did not matter`).replace('is $0.6827$. Reaching', 'is as before. Reaching')).claims)[0], /0\.9545: contradicts/)
    // Where the standard deviation can be moved to 5, it is something the figure shows.
    const movable = withSpec(RULE, (spec) => void (spec.controls = ['sd', 'interval']))
    assert.match(brief(read(movable.replace('Notice what did not matter', `${narrower} Notice what did not matter`).replace('is $0.6827$. Reaching', 'is as before. Reaching')).claims)[0], /0\.9545: agrees/)
  })

  test('TeX is made plain before it is matched', () => {
    assert.equal(plainMath('$P(\\mu - \\sigma \\le X \\leq 80) \\approx 0.68$'), 'P(\\mu - \\sigma <= X <= 80) ≈ 0.68')
    assert.equal(plainMath('\\nabla f(1.5,\\ 1) = \\left(3,\\, 2\\right), \\qquad x − 1'), '∇ f(1.5, 1) = (3, 2 ), ; x - 1')
    assert.equal(plainMath('\\lesssim \\geometry \\nablax'), '\\lesssim \\geometry \\nablax', 'a longer command that starts the same is another command')
  })
})

describe('where a figure sits, and whether it can be worked with', () => {
  test('each hand-written figure comes after its setup, is asked about before, explained after, and can be moved', () => {
    for (const text of [PARAMETERS, RULE, SEARCH, GRADIENT]) {
      const { blocks, id, spec } = read(text)
      const place = figurePlace(blocks, id)
      assert.ok(place.before >= FIGURE_SETUP_WORDS && place.after >= FIGURE_FOLLOW_WORDS, JSON.stringify(place))
      assert.equal(place.asksBefore, true, 'the paragraph before it asks for a prediction')
      assert.equal(figureMoves(spec), true)
    }
  })

  test('a figure that opens the section, one with nothing after it, and one nothing can be moved in', () => {
    const { lines, from, to } = figureLines(RULE)
    const block = lines.slice(from, to + 1)
    const first = [...block, '', ...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')
    assert.deepEqual(figureWarnings(first).map((w) => w.code), ['figure-unprepared'])
    assert.equal(figurePlace(parseSection('s', first), read(first).id).asksBefore, false)
    const last = [...lines.slice(0, from), ...lines.slice(to + 1), '', ...block].join('\n')
    assert.deepEqual(figureWarnings(last).map((w) => w.code), ['figure-unexplained'])
    const still = withSpec(RULE, (spec) => void (spec.controls = []))
    assert.deepEqual(figureWarnings(still), [], 'a valid static comparison does not need a control to earn its place')
    assert.equal(figureMoves(read(still).spec), false)
    // A search can always be stepped through, whatever else may be changed.
    const steps = withSpec(SEARCH, (spec) => void (spec.controls = []))
    assert.deepEqual(figureWarnings(steps), [])
    assert.equal(figureMoves(read(steps).spec as FigureSpec), true)
    for (const text of [first, last, still]) assert.equal(checkSection(text, expect).ok, true, 'warnings: the section is kept')
  })
})
