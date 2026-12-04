import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { BST, GRADIENT, NORMAL, PLAIN } from '../app/dev/figures/samples'
import { checkSection, figures, repairSection, type SectionExpectation } from '../app/lib/lesson-checks'
import { blockIds, blockText, parseSection, readingMinutes, type Block } from '../app/lib/written-lesson'

// A figure travels inside a section's text, as a block. These tests are about that text: that a figure block is
// never read as prose (whole, half-arrived or broken), that a mistake in one never swallows the lesson after it,
// that sections without figures parse as they always did, and that the lesson's checks treat a figure as a figure.

const SPEC = '{"type":"normal_distribution","v":1,"title":"The normal curve","goal":"See the mean move.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"controls":["mean"]}'
const PRETTY = JSON.stringify(JSON.parse(SPEC), null, 2)

type Shape = string | { box: string; title: string | null; open: boolean; blocks: Shape[] }
/** A text's blocks as a short outline, to compare structures. */
const shape = (blocks: Block[]): Shape[] =>
  blocks.map((b) =>
    b.type === 'box' ? { box: b.kind, title: b.title, open: b.open, blocks: shape(b.blocks) } : b.type === 'figure' ? `figure:${b.open ? 'open' : 'closed'}` : b.type,
  )
const parse = (text: string) => parseSection('s', text)

/** All the text a page would draw as words from these blocks: everything except a figure's specification. */
function drawnText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'paragraph':
        case 'heading':
        case 'code':
          return b.text
        case 'list':
          return b.items.join('\n')
        case 'math':
          return b.tex
        case 'table':
          return [b.header, ...b.rows].flat().join(' ')
        case 'figure':
          return ''
        case 'box':
          return `${b.title ?? ''}\n${drawnText(b.blocks)}\n${b.aside ? drawnText([b.aside]) : ''}`
      }
    })
    .join('\n')
}
/** Marks that only a specification has: if one shows up in drawn text, raw JSON reached the student. */
const JSON_MARKS = /normal_distribution|bst_search|gradient_field|"type"|"v"\s*:|"controls"|"mean"\s*:|"keys"|\{\s*"|"\s*:\s*\{|:::/

describe('a figure block in a section', () => {
  test('is one block, between the text around it, holding its specification as written', () => {
    const blocks = parse(`Before the figure.\n\n:::figure\n${SPEC}\n:::\n\nAfter the figure.`)
    assert.deepEqual(shape(blocks), ['paragraph', 'figure:closed', 'paragraph'])
    const figure = blocks[1]
    assert.ok(figure.type === 'figure')
    assert.equal(figure.raw, SPEC)
    assert.deepEqual(blockIds(blocks), ['s-b1', 's-b2', 's-b3'])
  })

  test('however the specification is laid out', () => {
    for (const body of [SPEC, PRETTY, '```json\n' + PRETTY + '\n```', '\n\n' + PRETTY + '\n\n']) {
      const blocks = parse(`Before.\n:::figure\n${body}\n:::\nAfter.`)
      assert.deepEqual(shape(blocks), ['paragraph', 'figure:closed', 'paragraph'], body.slice(0, 20))
      const figure = blocks[1]
      assert.ok(figure.type === 'figure')
      assert.deepEqual(JSON.parse(figure.raw), JSON.parse(SPEC))
    }
    assert.deepEqual(shape(parse(`:::figure ${SPEC}\n:::\nAfter.`)), ['figure:closed', 'paragraph'])
    assert.deepEqual(shape(parse(`::: FIGURE\n${SPEC}\n:::`)), ['figure:closed'])
    assert.deepEqual(shape(parse(`:::Figure\r\n${SPEC}\r\n:::\r\nAfter.`)), ['figure:closed', 'paragraph'])
  })

  test('inside a box it belongs to the box, and its fence closes only itself', () => {
    const blocks = parse(`:::example A worked example\nSet-up.\n:::figure\n${SPEC}\n:::\nConclusion.\n:::\nAfter the box.`)
    assert.deepEqual(shape(blocks), [{ box: 'example', title: 'A worked example', open: false, blocks: ['paragraph', 'figure:closed', 'paragraph'] }, 'paragraph'])
  })

  test('a forgotten closing fence ends the figure with its object: the lesson after it is never swallowed', () => {
    const blocks = parse(`:::figure\n${PRETTY}\n\nThe paragraph after the figure.\n\n### A heading\n\n- an item`)
    assert.deepEqual(shape(blocks), ['figure:closed', 'paragraph', 'heading', 'list'])
    // Wrapped in a code fence and never closed: the stray fence line doesn't open a code block around the lesson.
    assert.deepEqual(shape(parse('Before.\n:::figure\n```json\n' + SPEC + '\n```\n\nAfter.\n\nMore.')), ['paragraph', 'figure:closed', 'paragraph', 'paragraph'])
  })

  test('a broken object ends at the first line that cannot be JSON', () => {
    const broken = `:::figure\n{"type":"normal_distribution",\n "mean": {"value": 0\n\nThe object above was never closed, and this is prose.\n\n1. A step.\n2. Another.\n\n:::example After it\nInside.\n:::\nThe end.`
    const blocks = parse(broken)
    assert.deepEqual(shape(blocks), ['figure:closed', 'paragraph', 'list', { box: 'example', title: 'After it', open: false, blocks: ['paragraph'] }, 'paragraph'])
    assert.ok(!JSON_MARKS.test(drawnText(blocks)))
  })

  test('a block that runs past any figure’s size is closed, and what follows is text again', () => {
    const runaway = `:::figure\n{"title":"${'x'.repeat(5000)}\nStill the lesson.\n\nAnother paragraph.`
    assert.deepEqual(shape(parse(runaway)), ['figure:closed', 'paragraph', 'paragraph'])
    const many = `:::figure\n{\n${Array.from({ length: 400 }, (_, i) => `"k${i}": "${'y'.repeat(20)}",`).join('\n')}\n"last": 1\n`
    const blocks = parse(many + 'Text after far too long a block.')
    assert.equal(blocks.at(-1)?.type, 'paragraph')
  })

  test('a box that an older lesson called "figure" is still the box it was', () => {
    // Written before figures existed: prose in a box named "figure" stays a note box with that title.
    assert.deepEqual(shape(parse(':::figure\nThe slide shows a bell-shaped curve.\n:::\nAfter.')), [
      { box: 'note', title: 'Figure', open: false, blocks: ['paragraph'] },
      'paragraph',
    ])
    assert.deepEqual(shape(parse(':::figure A sketch of the curve\nThe slide shows a curve.\n:::')), [
      { box: 'note', title: 'A sketch of the curve', open: false, blocks: ['paragraph'] },
    ])
    assert.deepEqual(shape(parse(':::figure\n```python\nprint(1)\n```\n:::\nAfter.')), [{ box: 'note', title: 'Figure', open: false, blocks: ['code'] }, 'paragraph'])
    assert.deepEqual(shape(parse(':::figures\nNot a figure.\n:::')), [{ box: 'note', title: 'Figures', open: false, blocks: ['paragraph'] }])
    // A fence inside a formula or a code block is not a fence at all.
    assert.deepEqual(shape(parse('```\n:::figure\n{"a":1}\n:::\n```')), ['code'])
  })

  test('sections without a figure parse exactly as before', () => {
    const blocks = parseSection(PLAIN.id, PLAIN.text)
    assert.deepEqual(shape(blocks), ['paragraph', { box: 'definition', title: 'Standardizing', open: false, blocks: ['paragraph', 'math', 'paragraph'] }, 'list', 'table'])
    assert.deepEqual(blockIds(blocks), ['plain-b1', 'plain-b2', 'plain-b3', 'plain-b4', 'plain-b5', 'plain-b6', 'plain-b7'])
  })

  test('it is named, not read out, wherever a block is turned into words', () => {
    const [figure] = parse(`:::figure\n${SPEC}\n:::`)
    assert.equal(blockText(figure), 'Figure: The normal curve')
    assert.equal(blockText(parse(':::figure\n{"oops":\n:::')[0]), 'Figure')
    // Looked at and tried rather than read: about half a minute, whatever the size of its specification.
    assert.equal(readingMinutes(`:::figure\n${SPEC}\n:::`), readingMinutes(`:::figure\n${PRETTY}\n:::`))
    assert.equal(readingMinutes(`:::figure\n${SPEC}\n:::`), 1)
    const prose = 'word '.repeat(390)
    assert.equal(readingMinutes(prose + `\n:::figure\n${SPEC}\n:::`), readingMinutes(prose + ' ' + 'word '.repeat(100)))
    // An older "figure" box is still read as the prose it is.
    assert.equal(readingMinutes(':::figure\n' + 'word '.repeat(600) + '\n:::'), 3)
  })
})

describe('while the section is still being written', () => {
  test('a figure that has not ended is open, and nothing of it is text', () => {
    assert.deepEqual(shape(parse('Before.\n:::figure')), ['paragraph', 'figure:open'])
    assert.deepEqual(shape(parse('Before.\n:::figure\n')), ['paragraph', 'figure:open'])
    assert.deepEqual(shape(parse('Before.\n:::figure\n```json\n')), ['paragraph', 'figure:open'])
    assert.deepEqual(shape(parse('Before.\n:::figure\n{"type":"normal_dis')), ['paragraph', 'figure:open'])
    assert.deepEqual(shape(parse(`Before.\n:::figure\n${SPEC}`)), ['paragraph', 'figure:open'])
    assert.deepEqual(shape(parse(`Before.\n:::figure\n${SPEC}\n::`)), ['paragraph', 'figure:closed', 'paragraph'])
    assert.deepEqual(shape(parse(`Before.\n:::figure\n${SPEC}\n:::`)), ['paragraph', 'figure:closed'])
  })

  test('at every point of its arrival, no part of a specification is drawn as text and no block changes its id', () => {
    for (const text of [NORMAL.text, BST.text, GRADIENT.text, `Intro.\n\n:::example With a figure inside\nSet-up.\n:::figure\n${PRETTY}\n:::\nConclusion.\n:::\n\nAfter.`, 'Before.\n:::figure\n```json\n' + PRETTY + '\n```\n:::\nAfter.']) {
      const finalIds = blockIds(parseSection('live', text))
      for (let i = 0; i <= text.length; i++) {
        const blocks = parseSection('live', text.slice(0, i))
        const drawn = drawnText(blocks)
        assert.ok(!JSON_MARKS.test(drawn), `after ${i} characters the page would draw: ${JSON_MARKS.exec(drawn)?.[0]} in "${drawn.slice(-80)}"`)
        // Blocks already on the page keep their ids as more text arrives, so the reading position holds.
        const ids = blockIds(blocks)
        assert.deepEqual(ids.slice(0, -1), finalIds.slice(0, Math.max(0, ids.length - 1)), `ids after ${i} characters`)
        // At most one figure is ever open, and only at the very end of what has arrived.
        const all = figures(blocks)
        assert.ok(all.filter((f) => f.open).length <= 1)
      }
    }
  })
})

describe('the lesson’s checks', () => {
  const expect: SectionExpectation = { id: 's2', title: 'What the mean does', kind: 'concept', minutes: 5, workedExample: false, concepts: [] }
  const prose = (n: number) => Array.from({ length: n }, (_, i) => `Sentence ${i + 1} explains one more step of the idea in plain words for the student.`).join(' ')
  const lesson = (figure: string) => `${prose(12)}\n\n:::figure\n${figure}\n:::\n\n${prose(6)}`

  test('a figure is not teaching text: its specification is neither counted nor read as prose', () => {
    const withFigure = checkSection(lesson(SPEC), expect)
    const without = checkSection(`${prose(12)}\n\n${prose(6)}`, expect)
    assert.equal(withFigure.words, without.words)
    assert.deepEqual(withFigure.errors, [])
    assert.deepEqual(withFigure.warnings, [])
    // A section that is only a figure has taught nothing yet.
    assert.ok(checkSection(`:::figure\n${SPEC}\n:::`, expect).errors.some((e) => e.code === 'empty'))
  })

  test('a figure that cannot be drawn is reported with its reason, and never throws the section away', () => {
    const bad = checkSection(lesson(SPEC.replace('"value":1,"min":0.5', '"value":0,"min":0')), expect)
    assert.deepEqual(bad.errors, [])
    assert.deepEqual(bad.warnings, [{ code: 'figure-invalid', message: "A figure can't be drawn: sd: a standard deviation is above 0, so its min must be too" }])
    const unknown = checkSection(lesson('{"type":"rocket","v":1}'), expect)
    assert.equal(unknown.ok, true)
    assert.match(unknown.warnings[0].message, /There is no figure of type "rocket"/)
    assert.equal(figures(parseSection('s2', lesson(SPEC))).length, 1)
  })

  test('a figure left open at the very end is closed, inside whatever boxes are still open', () => {
    const cut = `${prose(18)}\n\n:::figure\n${SPEC}`
    const repaired = repairSection(cut, 'What the mean does')
    assert.ok(repaired.endsWith(`${SPEC}\n:::`))
    assert.deepEqual(shape(parseSection('s2', repaired)).slice(-1), ['figure:closed'])
    // Kept, with every word of its text counted; all the checks say is that nothing follows the figure.
    const closed = checkSection(repaired, expect)
    assert.deepEqual({ ...closed, warnings: closed.warnings.map((w) => w.code) }, { ok: true, errors: [], warnings: ['figure-unexplained'], words: checkSection(prose(18), expect).words })

    const inBox = repairSection(`${prose(18)}\n\n:::example In a box\nSet-up.\n:::figure\n${SPEC}`, 'What the mean does')
    assert.deepEqual(shape(parseSection('s2', inBox)).slice(-1), [{ box: 'example', title: 'In a box', open: false, blocks: ['paragraph', 'figure:closed'] }])

    // Cut in the middle of the object: it is closed, can't be drawn, and the section's text is kept.
    const midway = repairSection(`${prose(18)}\n\n:::figure\n{"type":"normal_distribution","v":1,"title":"The nor`, 'What the mean does')
    const checked = checkSection(midway, expect)
    assert.equal(checked.ok, true)
    assert.equal(checked.warnings[0]?.code, 'figure-invalid')
    // A finished section is left exactly as it was.
    assert.equal(repairSection(lesson(SPEC), 'What the mean does'), lesson(SPEC))
  })
})
