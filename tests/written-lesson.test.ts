import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderInline } from '../app/lib/lesson-render'
import {
  anchorAt,
  blockIds,
  cleanOutline,
  parseSection,
  pinAt,
  readingMinutes,
  scrollFor,
  splitDisplayMath,
} from '../app/lib/written-lesson'

const SECTION = `Today we study **moment generating functions** (MGFs).

:::definition What is a moment generating function?
The MGF of a random variable $X$ is

$$M_X(t) = E[e^{tX}].$$

When it exists near $t = 0$ it determines the distribution.
:::

:::example Example 1: MGF of a discrete random variable
Let $X \\sim \\text{Bernoulli}(p)$.
$$
M_X(t) = (1-p) + pe^t
$$
- $E[X] = M_X'(0) = p$
- $\\mathrm{Var}(X) = p(1-p)$
:::takeaways
- The MGF is $E[e^{tX}]$.
- Moments come from derivatives at $t = 0$.
:::
:::

### Why it matters
Next, a continuous example.`

describe('a written lesson section', () => {
  test('becomes paragraphs, boxes, formulas and lists with ids in reading order', () => {
    const blocks = parseSection('s2', SECTION)
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['paragraph', 'box', 'box', 'heading', 'paragraph'],
    )
    const def = blocks[1]
    assert.ok(def.type === 'box')
    assert.equal(def.kind, 'definition')
    assert.equal(def.title, 'What is a moment generating function?')
    assert.deepEqual(
      def.blocks.map((b) => b.type),
      ['paragraph', 'math', 'paragraph'],
    )
    const example = blocks[2]
    assert.ok(example.type === 'box')
    assert.equal(example.open, false)
    assert.deepEqual(
      example.blocks.map((b) => b.type),
      ['paragraph', 'math', 'list'],
    )
    assert.ok(example.aside?.type === 'box' && example.aside.kind === 'takeaways')
    assert.equal(blockIds(blocks)[0], 's2-b1')
    assert.equal(new Set(blockIds(blocks)).size, blockIds(blocks).length)
  })

  test('a section still being written shows what has arrived, with the open box still open', () => {
    const partial = SECTION.slice(0, SECTION.indexOf('When it exists'))
    const blocks = parseSection('s2', partial)
    const def = blocks[1]
    assert.ok(def.type === 'box' && def.open)
    assert.equal(def.blocks[1].type, 'math')
    // Ids of what was already there don't change as more text arrives.
    assert.deepEqual(blockIds(blocks), blockIds(parseSection('s2', SECTION)).slice(0, blockIds(blocks).length))
  })

  test('an unfinished formula still shows', () => {
    const blocks = parseSection('s1', 'Look:\n\n$$\nM_X(t) = E[')
    assert.equal(blocks[1].type, 'math')
  })

  test('inline text is escaped, with bold, italic and math drawn', () => {
    const html = renderInline('A **key** idea, *gently*: $x^2$ <script>')
    assert.match(html, /<strong>key<\/strong>/)
    assert.match(html, /<em>gently<\/em>/)
    assert.match(html, /katex/)
    assert.match(html, /&lt;script&gt;/)
    // A full stop after a formula doesn't wrap onto a line of its own.
    const sentence = renderInline('is infinite for all $t \\neq 0$. For example')
    assert.match(sentence, /<span class="whitespace-nowrap"><span class="katex">.*<\/span>\.<\/span> For example$/)
  })

  test('formulas written side by side get a frame each; braces and environments keep them whole', () => {
    assert.deepEqual(splitDisplayMath("E[X] = M_X'(0), \\qquad \\operatorname{Var}(X) = M_X''(0) - (M_X'(0))^2."), [
      "E[X] = M_X'(0),",
      "\\operatorname{Var}(X) = M_X''(0) - (M_X'(0))^2.",
    ])
    assert.deepEqual(splitDisplayMath('M_X(t) = E[e^{tX}]'), ['M_X(t) = E[e^{tX}]'])
    assert.deepEqual(splitDisplayMath('f(x) = \\begin{cases} 1 \\qquad x > 0 \\end{cases}').length, 1)
    assert.deepEqual(splitDisplayMath('\\text{a}{b \\qquad c}'), ['\\text{a}{b \\qquad c}'])
    assert.deepEqual(splitDisplayMath('a \\qquadx b'), ['a \\qquadx b'])
  })

  test('reading time counts formulas as slower than words', () => {
    assert.equal(readingMinutes('word '.repeat(400)), 2)
  })
})

describe('the lesson outline', () => {
  test('keeps real skills and pages, numbers sections s1, s2, ... and caps their length', () => {
    const outline = cleanOutline(
      [
        { title: 'Foundations', goal: 'Why', kind: 'foundations', skillIds: [1, 99], pages: [2, 3, 400], minutes: 6 },
        { title: '', goal: 'dropped' },
        { title: 'Example: Bernoulli', kind: 'nonsense', minutes: 90 },
      ],
      { skillIds: new Set([1, 2]), pages: new Set([1, 2, 3]) },
    )
    assert.deepEqual(
      outline.map((s) => [s.id, s.title, s.kind, s.skillIds, s.pages, s.minutes]),
      [
        ['s1', 'Foundations', 'foundations', [1], [2, 3], 6],
        ['s2', 'Example: Bernoulli', 'concept', [], [], 30],
      ],
    )
  })
})

describe('the reading position', () => {
  const blocks = [
    { id: 's1-b1', section: 's1', top: 0, height: 200 },
    { id: 's1-b2', section: 's1', top: 200, height: 400 },
    { id: 's2-b1', section: 's2', top: 600, height: 100 },
  ]

  test('is the block at the top of the view and how far into it', () => {
    assert.deepEqual(anchorAt(300, blocks), { section: 's1', block: 's1-b2', offset: 0.25 })
    assert.deepEqual(anchorAt(0, blocks), { section: 's1', block: 's1-b1', offset: 0 })
  })

  test('comes back to the same words after the column changes width', () => {
    const anchor = anchorAt(300, blocks)!
    // The column got narrower: the same block is now taller and lower down.
    assert.equal(scrollFor(anchor, { top: 260, height: 520 }), 390)
  })

  test('past the last block it is the end of the last block, and with no blocks there is no place', () => {
    assert.deepEqual(anchorAt(5000, blocks), { section: 's2', block: 's2-b1', offset: 1 })
    assert.equal(anchorAt(0, []), null)
    assert.equal(scrollFor({ section: 's9', block: 's9-b1', offset: 0.5 }, undefined), null, 'a block that is not on the page has no position')
  })
})

describe('the passage held in place while the page changes', () => {
  const blocks = [
    { id: 's1-title', top: 0, height: 40 },
    { id: 's1-b1', top: 60, height: 200 },
    // A figure: tall, and the block most likely to change size.
    { id: 's1-b2', top: 290, height: 750 },
    { id: 's1-b3', top: 1076, height: 120 },
    { id: 's2-title', top: 1260, height: 40 },
  ]

  test('is the first block that starts at or below the top of the view: it is all on screen', () => {
    assert.equal(pinAt(0, blocks)?.id, 's1-title')
    assert.equal(pinAt(60, blocks)?.id, 's1-b1', 'a block that starts exactly at the top counts')
    assert.equal(pinAt(61, blocks)?.id, 's1-b2')
    assert.equal(pinAt(60.4, blocks)?.id, 's1-b1', 'less than half a pixel is the same place')
  })

  test('is never the block the view starts inside, which may be the one changing size', () => {
    // The view starts 300 px into the figure: what is held is the paragraph under it, not the figure.
    assert.equal(pinAt(590, blocks)?.id, 's1-b3')
    // Whatever the figure then does, scrolling by what that paragraph moved puts it back where it was.
    const before = pinAt(590, blocks)!
    const after = blocks.map((b) => (b.top > 290 ? { ...b, top: b.top + 480 } : b.id === 's1-b2' ? { ...b, height: b.height + 480 } : b))
    const moved = after.find((b) => b.id === before.id)!.top - before.top
    assert.equal(moved, 480)
    assert.equal(pinAt(590 + moved, after)?.id, 's1-b3', 'after the page is scrolled by that much, the same block is the one held')
  })

  test('inside the last block there is nothing below to hold: the last block is held', () => {
    assert.equal(pinAt(1280, blocks)?.id, 's2-title')
    assert.equal(pinAt(9000, blocks)?.id, 's2-title')
    assert.equal(pinAt(0, []), null)
  })
})

// ---------- rendering problems seen in benchmark lessons ----------

describe('rendering what models actually write', () => {
  test('a Markdown table is a table, with alignment, and pipes inside formulas stay in their cell', () => {
    const blocks = parseSection(
      's2',
      `The surrogate's weights:

| Feature | Weight $w_i$ | Meaning |
|:---|---:|:---:|
| rain | $+1.47$ | more rain, more delay |
| $|x - x'|$ | $0.20$ | distance \\| kernel |
| short row |

After the table.`,
    )
    const table = blocks.find((b) => b.type === 'table')
    assert.ok(table && table.type === 'table', 'the table was left as raw text')
    assert.deepEqual(table.header, ['Feature', 'Weight $w_i$', 'Meaning'])
    assert.deepEqual(table.align, ['left', 'right', 'center'])
    assert.deepEqual(table.rows[1], ["$|x - x'|$", '$0.20$', 'distance | kernel'])
    assert.deepEqual(table.rows[2], ['short row', '', ''], 'short rows are padded to the header')
    assert.equal(blocks.at(-1)?.type, 'paragraph')
  })

  test('pipes without a header rule stay text, so the checks can report them', () => {
    const blocks = parseSection('s1', '| a | b |\n| 1 | 2 |')
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['paragraph'],
    )
  })

  test('a numbered list keeps counting after a displayed formula', () => {
    const blocks = parseSection(
      's3',
      `1. Compute the scores:
$$S = QK^\\top$$
2. Scale them by $\\sqrt{d_k}$.
$$\\tilde S = S / \\sqrt{d_k}$$
1. Apply the softmax row by row.

A new list after a paragraph starts again:

1. First
2. Second`,
    )
    const lists = blocks.filter((b) => b.type === 'list')
    assert.deepEqual(
      lists.map((l) => (l.type === 'list' ? [l.start, l.items.length] : null)),
      [
        [1, 1],
        [2, 1],
        [3, 1],
        [1, 2],
      ],
    )
  })

  test('\\[ \\] and \\( \\) are formulas too', () => {
    const blocks = parseSection('s1', 'The objective:\n\\[\n\\xi(x) = \\arg\\min_g L(f, g, \\pi_x)\n\\]\nwhere \\(g\\) is simple.')
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['paragraph', 'math', 'paragraph'],
    )
    assert.match(blocks[1].type === 'math' ? blocks[1].tex : '', /arg\\min_g/)
    assert.match(renderInline('where \\(g\\) is simple'), /class="katex"/)
  })

  test('a box of an unknown kind becomes a note and closes itself, not the example around it', () => {
    const blocks = parseSection(
      's4',
      `:::example Fitting LIME
Sample around $x$.
:::warning Careful
The kernel width matters.
:::
Then fit the weighted linear model.
:::
After the example.`,
    )
    const example = blocks[0]
    assert.ok(example.type === 'box' && example.kind === 'example')
    assert.deepEqual(
      example.blocks.map((b) => b.type),
      ['paragraph', 'box', 'paragraph'],
      'the closing of the warning closed the example',
    )
    const warning = example.blocks[1]
    assert.ok(warning.type === 'box' && warning.kind === 'note' && warning.title === 'Careful')
    assert.equal(blocks[1].type, 'paragraph')
    const proof = parseSection('s5', ':::proof\nBy linearity.\n:::')[0]
    assert.ok(proof.type === 'box' && proof.kind === 'theorem' && proof.title === 'Proof')
  })

  test('a kind written with a capital letter is that kind, with its title', () => {
    const blocks = parseSection('s1', ':::Definition Kernel width\nHow far the weights reach.\n:::\n:::NOTE\nIt matters.\n:::\n:::Example Lyceo example: two points\nSample.\n:::\nAfter.')
    assert.deepEqual(
      blocks.map((b) => (b.type === 'box' ? [b.kind, b.title, b.open, b.blocks.length, !!b.own] : b.type)),
      [['definition', 'Kernel width', false, 1, false], ['note', null, false, 1, false], ['example', 'two points', false, 1, true], 'paragraph'],
    )
    // Before, the fence was read as a closing one: the box and its title were lost, and only its text was left.
    const proof = parseSection('s1', ':::Proof\nBy linearity.\n:::')[0]
    assert.ok(proof.type === 'box' && proof.kind === 'theorem' && proof.title === 'Proof')
    const figure = parseSection('s1', ':::Figure Figure 3: the curve\nThe curve rises.\n:::')[0]
    assert.ok(figure.type === 'box' && figure.kind === 'note' && figure.title === 'Figure 3: the curve')
  })

  test('only for names the page knows: any other word after a fence is read as it always was', () => {
    // A capitalised word that is no kind still closes the box it follows, and its words are dropped.
    const closed = parseSection('s1', ':::example A\nInside.\n::: End of the example\nOutside.')
    assert.deepEqual(closed.map((b) => (b.type === 'box' ? [b.kind, b.open, b.blocks.length] : b.type)), [['example', false, 1], 'paragraph'])
    // In lower case an unknown name opens a note called by that name, as before.
    const opened = parseSection('s1', ':::insight\nA thought.\n:::')[0]
    assert.ok(opened.type === 'box' && opened.kind === 'note' && opened.title === 'Insight')
    // Words inside a line are never a fence.
    assert.deepEqual(parseSection('s1', 'A :::Definition in a sentence.').map((b) => b.type), ['paragraph'])
  })

  test('a box opened under another name remembers what it was called; one opened as a kind has nothing to remember', () => {
    const called = (text: string) => {
      const b = parseSection('s1', text)[0]
      return b.type === 'box' ? [b.kind, b.called ?? null, b.title] : null
    }
    assert.deepEqual(called(':::warning Careful\nA.\n:::'), ['note', 'Warning', 'Careful'])
    assert.deepEqual(called(':::intuition Why it works\nA.\n:::'), ['note', 'Intuition', 'Why it works'])
    assert.deepEqual(called(':::proof\nA.\n:::'), ['theorem', 'Proof', 'Proof'])
    assert.deepEqual(called(':::Lemma A small step\nA.\n:::'), ['theorem', 'Lemma', 'A small step'])
    assert.deepEqual(called(':::exercise\nA.\n:::'), ['practice', 'Exercise', 'Exercise'])
    assert.deepEqual(called(':::figure Figure 3\nIn words.\n:::'), ['note', 'Figure', 'Figure 3'])
    for (const kind of ['definition', 'theorem', 'example', 'note', 'takeaways', 'practice']) assert.deepEqual(called(`:::${kind} T\nA.\n:::`), [kind, null, 'T'])
  })

  test('a stray closing fence is ignored and an unclosed box stays marked open', () => {
    const blocks = parseSection('s1', 'Text.\n:::\n:::definition Kernel\nA weight.')
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['paragraph', 'box'],
    )
    assert.ok(blocks[1].type === 'box' && blocks[1].open)
  })

  test('headings of any level, code kept as written, rules and quote markers dropped', () => {
    const blocks = parseSection('s1', '# Attention\n\n---\n\n> Attention is a weighted average.\n\n```python\nw = softmax(s)\n```')
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['heading', 'paragraph', 'code'],
    )
    assert.equal(blocks[1].type === 'paragraph' ? blocks[1].text : '', 'Attention is a weighted average.')
    assert.equal(blocks[2].type === 'code' ? blocks[2].text : '', 'w = softmax(s)')
  })

  test('generated HTML and links never become markup', () => {
    const html = renderInline('<img src=x onerror="alert(1)"> and $\\href{javascript:alert(1)}{click}$')
    assert.doesNotMatch(html, /<img|onerror="|href="javascript/i)
    const cell = parseSection('s1', '| a |\n|---|\n| <script>alert(1)</script> |')[0]
    assert.ok(cell.type === 'table')
    assert.doesNotMatch(renderInline(cell.rows[0][0]), /<script/i)
  })
})
