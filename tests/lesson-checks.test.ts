import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  checkAnswer,
  checkExplanation,
  checkPlan,
  checkSection,
  conceptCoverage,
  repairSection,
  type SectionExpectation,
} from '../app/lib/lesson-checks'
import { parseSection } from '../app/lib/written-lesson'

// Representative failures from the benchmark's lessons: an empty section, the section on fitting LIME that only
// named the surrogate model, a box that never closed, formulas KaTeX can't draw, a table without its rule, and
// corrective feedback that never gave the answer.

const FIT: SectionExpectation = {
  id: 's3',
  title: 'Fitting the local surrogate',
  kind: 'concept',
  minutes: 8,
  workedExample: true,
  concepts: [{ name: 'Fitting the local surrogate model', keyResult: '$\\xi(x) = \\arg\\min_{g \\in G} \\mathcal{L}(f, g, \\pi_x) + \\Omega(g)$' }],
}

const filler = (n: number) =>
  Array.from({ length: n }, (_, i) => `Sentence ${i + 1} explains one more step of the idea in plain words for the student.`).join(' ')

const GOOD_FIT = `LIME answers one question: why did the model predict this for **this** input? It does so by **fitting the local surrogate model**, a simple model that imitates $f$ only near $x$.

### The objective

The explanation is the simple model that is faithful near $x$ and still simple:

$$\\xi(x) = \\arg\\min_{g \\in G} \\mathcal{L}(f, g, \\pi_x) + \\Omega(g)$$

Here $\\mathcal{L}$ measures how unfaithful $g$ is to $f$ in the neighborhood weighted by $\\pi_x$, and $\\Omega(g)$ penalizes complexity. ${filler(14)}

### Fitting the local surrogate, step by step

1. Sample perturbed points $z$ around $x$.
2. Weight each one by its proximity $\\pi_x(z)$.
$$\\pi_x(z) = \\exp(-D(x, z)^2 / \\sigma^2)$$
3. Fit a weighted linear model $g$ to the predictions $f(z)$.

:::example Fitting the local surrogate on three points
With weights $\\pi_x = 0.9, 0.5, 0.1$ and predictions $f(z) = 7, 5, 2$, the weighted mean is
$$\\frac{0.9 \\cdot 7 + 0.5 \\cdot 5 + 0.1 \\cdot 2}{1.5} = 6.0$$
so nearby points dominate the fit.
:::takeaways
- Near points count more.
:::
:::

${filler(6)}`

describe('a section', () => {
  test('a section that teaches its concept, with its objective and a worked example, passes', () => {
    const r = checkSection(GOOD_FIT, FIT)
    assert.deepEqual(r.errors, [])
    assert.ok(r.ok && r.words > 220)
  })

  test('an empty section, a heading alone, or a refusal is not a section', () => {
    for (const text of ['', '### Fitting the local surrogate', `I'm sorry, I can't write this section.`]) {
      const r = checkSection(text, FIT)
      assert.equal(r.ok, false, JSON.stringify(text))
      assert.ok(r.errors.some((e) => e.code === 'empty' || e.code === 'not-teaching'))
    }
  })

  test('naming the surrogate model in passing is not teaching how to fit it', () => {
    const passing = `${filler(30)} LIME uses a local surrogate model. ${filler(5)}\n\n:::example A number\n$$2 + 3 = 5$$\n:::`
    const r = checkSection(passing, FIT)
    assert.ok(r.errors.some((e) => e.code === 'concept-mentioned' || e.code === 'concept-missing'), JSON.stringify(r.errors))
  })

  test('teaching the procedure without ever writing its objective is caught', () => {
    const noObjective = GOOD_FIT.replace(/\$\$\\xi[^$]+\$\$/, 'We pick the best simple model.').replace(/\\mathcal\{L\}|\\Omega\(g\)|\\pi_x/g, 'it')
    const r = checkSection(noObjective, FIT)
    assert.ok(r.errors.some((e) => e.code === 'concept-core-missing'), JSON.stringify(r.errors))
  })

  test('the concept must be taught in the section given it, whatever the other sections say', () => {
    const elsewhere = `${filler(30)}\n\n:::example Numbers\n$$0.9 \\cdot 7 = 6.3$$\n:::`
    const r = checkSection(elsewhere, FIT)
    assert.ok(r.errors.some((e) => e.code === 'concept-missing'))
  })

  test('a required worked example is required', () => {
    const r = checkSection(GOOD_FIT.replace(/:::example[\s\S]*?:::\n:::/, ''), FIT)
    assert.ok(r.errors.some((e) => e.code === 'example-missing'))
    assert.ok(checkSection(GOOD_FIT.replace(/:::example[\s\S]*?:::\n:::/, ''), { ...FIT, workedExample: false }).ok)
  })

  test('a box left open, a formula KaTeX can’t draw, a stray $, a table without its rule', () => {
    const cases: [string, string][] = [
      [GOOD_FIT.replace(/:::\n\n/, '\n\n').replace(/:::takeaways[\s\S]*$/, ''), 'unclosed-box'],
      [`${GOOD_FIT}\n\nAnd $\\frac{a}{$ more.`, 'math'],
      [`${GOOD_FIT}\n\nThe cost is $5 per run.`, 'math'],
      [`${GOOD_FIT}\n\n| feature | weight |\n| rain | 1.47 |`, 'table'],
    ]
    for (const [text, code] of cases) {
      const r = checkSection(text, FIT)
      assert.ok(r.errors.some((e) => e.code === code), `${code}: ${JSON.stringify(r.errors)}`)
    }
  })

  test('what can be fixed without a model is fixed: a repeated title, a wrong heading level, an open box', () => {
    const broken = `## Fitting the local surrogate\n# The objective\n${GOOD_FIT}\n:::note Watch out\nThe kernel width matters.`
    const fixed = repairSection(broken, FIT.title)
    assert.doesNotMatch(fixed, /^##? /m)
    assert.ok(!fixed.startsWith('### Fitting the local surrogate\n'))
    assert.deepEqual(checkSection(fixed, FIT).errors, [])
  })
})

describe('coverage', () => {
  test('counts the places a concept is taught and whether its core formula is written', () => {
    const c = conceptCoverage(parseSection('s3', GOOD_FIT), FIT.concepts[0])
    assert.ok(c.nameShare === 1 && c.places >= 2 && c.named && c.coreShare >= 0.5)
  })
})

describe('a plan', () => {
  test('every concept taught by a section, and nothing built on a concept taught later', () => {
    const sections = [
      { id: 's1', title: 'Scores', kind: 'concept' as const, concepts: ['Attention scores'] },
      { id: 's2', title: 'Softmax', kind: 'concept' as const, concepts: ['Attention weights'] },
    ]
    assert.ok(
      checkPlan({
        concepts: [
          { name: 'Attention scores', dependsOn: ['Dot products'] },
          { name: 'Attention weights', dependsOn: ['Attention scores'] },
        ],
        sections,
      }).ok,
    )
    const wrong = checkPlan({
      concepts: [
        { name: 'Attention scores', dependsOn: ['Attention weights'] },
        { name: 'Attention weights', dependsOn: [] },
        { name: 'Multi-head attention', dependsOn: [] },
      ],
      sections,
    })
    assert.deepEqual(
      wrong.errors.map((e) => e.code),
      ['order', 'concept-unassigned'],
    )
  })
})

describe('corrective feedback', () => {
  const body =
    'Your answer divides each score by the sum, which treats softmax as plain normalization. Softmax exponentiates first: $e^{2}$ and $e^{0}$, so the larger score gets far more weight than its share of the sum.'
  test('it must state the correct answer to the question it follows', () => {
    const number = { correct: { type: 'number' as const, value: 0.88 }, graded: false }
    assert.ok(checkExplanation(body, 'Back to the question: the weights are 0.88 and 0.12.', number).ok)
    assert.ok(checkExplanation(body, '', number).errors.some((e) => e.code === 'answer-missing'))
    const choice = { correct: { type: 'choice' as const, letter: 'B', text: 'They sum to one' }, graded: false }
    assert.ok(checkExplanation(body, 'So the answer is B: they sum to one.', choice).ok)
    const text = { correct: { type: 'text' as const, text: 'the kernel weights nearby samples more heavily' }, graded: false }
    assert.ok(checkExplanation(`${body} The kernel weights nearby samples more heavily.`, '', text).ok)
  })

  test('on graded work it must not give the answer away', () => {
    const graded = { correct: { type: 'number' as const, value: 0.88 }, graded: true }
    assert.ok(checkExplanation(body, '', graded).ok)
    assert.ok(checkExplanation(body, 'The answer is 0.88.', graded).errors.some((e) => e.code === 'answer-given'))
  })
})

describe('a quick answer', () => {
  test('there is one and its formulas draw', () => {
    assert.ok(checkAnswer('The weights sum to one because softmax divides by $\\sum_j e^{s_j}$.').ok)
    assert.equal(checkAnswer('').ok, false)
    assert.equal(checkAnswer('It is $\\frac{1}{$.').ok, false)
  })
})
