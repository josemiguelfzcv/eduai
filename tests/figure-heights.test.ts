import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { FIGURES_PER_SECTION, figureKind } from '../app/lib/figures/block'
import { HELD_UNKNOWN, REMEMBERED, heldHeight, isMeasured, readMeasured, usualHeight, withMeasured, type Measured } from '../app/lib/figures/heights'
import { checkSection, figures, type SectionExpectation } from '../app/lib/lesson-checks'
import { figuresOf, parseSection } from '../app/lib/written-lesson'
import { BST, GRADIENT, NORMAL, VARIANTS } from '../app/dev/figures/samples'

// A figure's place is held at about the figure's own height before the figure is there, so the text under it
// doesn't jump when it appears, and a section draws its first two figures and no more. Both are decided from the
// text of the block alone, before any figure code has been downloaded.

const spec = (text: string) => parseSection('s', text).flatMap((b) => (b.type === 'figure' ? [b.raw] : []))[0]

describe('the kind of a figure, read off its text', () => {
  test('is the type its specification names, however it is laid out', () => {
    assert.equal(figureKind(spec(NORMAL.text)), 'normal_distribution')
    assert.equal(figureKind(spec(BST.text)), 'bst_search')
    assert.equal(figureKind(spec(GRADIENT.text)), 'gradient_field')
    assert.equal(figureKind('{"type":"bst_search","v":1}'), 'bst_search')
    assert.equal(figureKind('{\n  "v": 1,\n  "type" : "gradient_field"'), 'gradient_field')
  })

  test('is known as soon as the type has arrived, and not before', () => {
    const raw = spec(NORMAL.text)
    const at = raw.indexOf('"normal_distribution"') + '"normal_distribution"'.length
    assert.equal(figureKind(raw.slice(0, at - 3)), null, 'half a name is no name')
    assert.equal(figureKind(raw.slice(0, at)), 'normal_distribution')
    assert.equal(figureKind(''), null)
  })

  test('is only ever a name: nothing in a specification can make it anything else', () => {
    assert.equal(figureKind('{"type":"<script>alert(1)</script>"}'), null)
    assert.equal(figureKind('{"type":"Rocket Launch"}'), null)
    assert.equal(figureKind(`{"type":"${'a'.repeat(80)}"}`), null)
    // A kind nobody knows is a name like any other; what is drawn is decided by the checks, not by this.
    assert.equal(figureKind('{"type":"rocket_launch"}'), 'rocket_launch')
    assert.equal(usualHeight('rocket_launch', 800), HELD_UNKNOWN)
  })
})

describe('the height held for a figure', () => {
  test('is several times the old 240 px for every kind there is, and less where a figure sets its parts side by side', () => {
    for (const kind of ['normal_distribution', 'bst_search', 'gradient_field']) {
      for (const width of [456, 620, 720, 852, 960]) assert.ok(usualHeight(kind, width) >= 600, `${kind} at ${width}`)
      assert.ok(usualHeight(kind, 620) >= usualHeight(kind, 900), `${kind}: narrow is at least as tall as wide`)
    }
    assert.ok(usualHeight('bst_search', 620) - usualHeight('bst_search', 900) >= 150)
    assert.ok(usualHeight('gradient_field', 620) - usualHeight('gradient_field', 900) >= 300)
    assert.equal(usualHeight(null, 800), HELD_UNKNOWN)
  })

  test('is close to what the figures really measure in a lesson', () => {
    // Heights measured in the page column of the real shell (a browser, 1 December 2026), frame included.
    const seen: [kind: string, raw: string, width: number, height: number][] = [
      ['normal_distribution', spec(NORMAL.text), 852, 752],
      ['normal_distribution', spec(NORMAL.text), 596, 705],
      ['bst_search', spec(BST.text), 852, 712],
      ['bst_search', spec(BST.text), 636, 920],
      ['gradient_field', spec(GRADIENT.text), 852, 823],
      ['gradient_field', spec(GRADIENT.text), 636, 1236],
      ['gradient_field', spec(VARIANTS.find((v) => v.id === 'gradient-surface')!.text), 852, 909],
      ['gradient_field', spec(VARIANTS.find((v) => v.id === 'gradient-surface')!.text), 636, 1406],
    ]
    for (const [kind, raw, width, height] of seen) {
      const held = usualHeight(kind, width, raw)
      assert.ok(Math.abs(held - height) <= 60, `${kind} at ${width}: held ${held}, measured ${height}`)
      assert.ok(Math.abs(HELD_UNKNOWN - height) > 400, 'the fixed placeholder was off by far more')
    }
  })

  test('a function opened as a surface is held taller than the same function seen from above', () => {
    const map = '{"type":"gradient_field","show":{"curves":true}}'
    const surface = '{"type":"gradient_field","show":{"curves":true,"surface": true}}'
    for (const width of [620, 852]) assert.ok(usualHeight('gradient_field', width, surface) - usualHeight('gradient_field', width, map) >= 100)
    assert.equal(usualHeight('gradient_field', 852, '{"show":{"surface":false}}'), usualHeight('gradient_field', 852))
  })

  test('is exactly what the figure measured the last time, at the same width', () => {
    assert.equal(heldHeight('bst_search', 852, '', [852, 712.41]), 712.41)
    assert.equal(heldHeight('bst_search', 853, '', [852, 712.41]), 712.41, 'a pixel of difference is the same width')
  })

  test('at another width it uses what was measured only if the figure is laid out the same way there', () => {
    assert.equal(heldHeight('bst_search', 900, '', [852, 712.41]), 712.41, 'both side by side')
    assert.equal(heldHeight('bst_search', 620, '', [852, 712.41]), usualHeight('bst_search', 620), 'stacked now: the usual')
    assert.equal(heldHeight('gradient_field', 852, '', [620, 1429]), usualHeight('gradient_field', 852))
    assert.equal(heldHeight(null, 852, '', [852, 500]), 500, 'its own size is believed whatever its kind')
    assert.equal(heldHeight(null, 600, '', [852, 500]), HELD_UNKNOWN)
  })
})

describe('the sizes kept on a device', () => {
  test('only sizes a figure could have are believed', () => {
    for (const good of [[852, 752], [456, 1523.5], [620, 46.9]]) assert.ok(isMeasured(good), JSON.stringify(good))
    for (const bad of [[852], [852, 752, 1], ['852', 752], [852, NaN], [852, Infinity], [0, 752], [852, 12], [852, 90000], [90000, 752], null, {}, 'x', [null, null]])
      assert.ok(!isMeasured(bad), JSON.stringify(bad))
  })

  test('whatever storage holds, reading it never fails and never keeps what is not a size', () => {
    assert.equal(readMeasured(null).size, 0)
    for (const junk of ['', 'not json', '[]', '"text"', '42', 'null', '{"a":1}', '{"a":[1,2]}', '{"a":{"b":[852,752]}}']) assert.equal(readMeasured(junk).size, 0, junk)
    const read = readMeasured(JSON.stringify({ 's1/s1-b2/abc': [852, 752.5], bad: [1, 2], worse: 'x', [`k${'y'.repeat(300)}`]: [852, 700] }))
    assert.deepEqual([...read], [['s1/s1-b2/abc', [852, 752.5]]])
  })

  test('the latest are kept, a figure seen again moves to the end, and the oldest go first', () => {
    let all = new Map<string, Measured>()
    for (let i = 0; i < REMEMBERED + 5; i++) all = withMeasured(all, `f${i}`, [852, 700 + i])
    assert.equal(all.size, REMEMBERED)
    assert.ok(!all.has('f0') && !all.has('f4') && all.has('f5') && all.has(`f${REMEMBERED + 4}`))
    const again = withMeasured(all, 'f5', [851.6, 712.409])
    assert.equal([...again.keys()].at(-1), 'f5')
    assert.deepEqual(again.get('f5'), [852, 712.41], 'a width in whole pixels, a height to the hundredth')
    assert.equal(again.size, REMEMBERED)
    assert.deepEqual(all.get('f5'), [852, 705], 'the map it was given is left as it was')
    // What is written is what is read back.
    assert.deepEqual([...readMeasured(JSON.stringify(Object.fromEntries(again)))], [...again])
  })
})

describe('two figures to a section', () => {
  const figure = (title: string) =>
    `:::figure\n{"type":"normal_distribution","v":1,"title":"${title}","goal":"See the mean move.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"controls":["mean"]}\n:::`
  /** A paragraph of `n` sentences; `from` keeps two paragraphs of a section from being the same one. */
  const prose = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `Sentence ${from + i + 1} explains one more step of the idea in plain words for the student.`).join(' ')
  const expect: SectionExpectation = { id: 's2', title: 'What the mean does', kind: 'concept', minutes: 5, workedExample: false, concepts: [] }

  test('is the limit', () => assert.equal(FIGURES_PER_SECTION, 2))

  test('figures are counted in reading order, wherever they sit: in the text, in a box, in the takeaways of an example', () => {
    const text = [prose(3), figure('one'), ':::example In a box', 'Set-up.', figure('two'), ':::takeaways', '- Keep this.', figure('three'), ':::', ':::', figure('four')].join('\n\n')
    const found = figuresOf(parseSection('s2', text))
    assert.deepEqual(found.map((f) => /"title":"(\w+)"/.exec(f.raw)?.[1]), ['one', 'two', 'three', 'four'])
    assert.equal(figures, figuresOf, "the checks and the page count them the same way")
  })

  test('a section with two figures passes as before', () => {
    const two = checkSection([prose(12), figure('one'), prose(4, 20), figure('two'), prose(4, 40)].join('\n\n'), expect)
    assert.deepEqual(two.errors, [])
    assert.deepEqual(two.warnings, [])
  })

  test('one past the limit is reported, in words, and never throws the section away', () => {
    const three = checkSection([prose(12), figure('one'), prose(4, 20), figure('two'), prose(4, 40), figure('three')].join('\n\n'), expect)
    assert.equal(three.ok, true)
    assert.deepEqual(three.errors, [])
    assert.deepEqual(three.warnings, [{ code: 'figure-limit', message: "The section has 3 figures; a section draws its first 2, so 1 of them isn't shown." }])
    const five = checkSection([prose(12), ...['a', 'b', 'c', 'd', 'e'].map(figure)].join('\n\n'), expect)
    assert.match(five.warnings[0].message, /5 figures; a section draws its first 2, so 3 of them aren't shown\./)
  })

  test('a figure that is not drawn is not checked for whether it could be', () => {
    const broken = figure('three').replace('"value":1,"min":0.5', '"value":0,"min":0')
    const result = checkSection([prose(12), figure('one'), figure('two'), broken].join('\n\n'), expect)
    // (Where the figures sit in the text is another matter, with warnings of its own: tests/figures-claims.test.ts.)
    const drawing = (codes: string[]) => codes.filter((code) => code === 'figure-limit' || code === 'figure-invalid')
    assert.deepEqual(drawing(result.warnings.map((w) => w.code)), ['figure-limit'])
    // Among the first two it is reported as it always was.
    const early = checkSection([prose(12), broken, figure('two')].join('\n\n'), expect)
    assert.deepEqual(drawing(early.warnings.map((w) => w.code)), ['figure-invalid'])
  })
})
