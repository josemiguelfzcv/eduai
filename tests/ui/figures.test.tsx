import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { FigureBoundary, isDownloadFailure } from '../../app/components/figures/FigureBoundary'
import { FigureFrame } from '../../app/components/figures/FigureFrame'
import { FigureUnavailable } from '../../app/components/figures/Placeholder'
import { RichText, SectionBody } from '../../app/components/learn/LessonDocument'
import { BROKEN, BST, GRADIENT, NORMAL, PLAIN, SAMPLES, VARIANTS } from '../../app/dev/figures/samples'

// What the page draws for a figure block, checked on the lesson's real components: the figure when its
// specification is good, a held place while it arrives, a quiet line when it can't be drawn, and in no case a
// character of the specification itself. These run without the server-only condition the other tests use, because
// they render client components (package.json: the second half of "test").

/** Marks that only a specification has: if one shows up in the page, raw JSON reached the student. */
const JSON_MARKS = /normal_distribution|bst_search|gradient_field|&quot;type&quot;|&quot;v&quot;|&quot;controls&quot;|&quot;mean&quot;|&quot;keys&quot;|&quot;function&quot;|\{&quot;|"type"|"controls"|:::/

/**
 * The page as it is once the code a figure loads on demand has arrived. The first pass lets that code load (React
 * hands its HTML over out of order while it does); the second draws everything in its place.
 */
async function settled(node: React.ReactNode): Promise<string> {
  const { prelude } = await prerenderToNodeStream(node)
  for await (const chunk of prelude) void chunk
  return renderToStaticMarkup(node)
}
/** The page drawn in one go, with whatever code has arrived so far. */
const atOnce = (node: React.ReactNode) => renderToStaticMarkup(node)

const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
/** The TeX of every formula on the page, as KaTeX records it. */
const formulas = (html: string) => [...html.matchAll(/<annotation encoding="application\/x-tex">([^<]*)<\/annotation>/g)].map((m) => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))

describe('a figure in a lesson', () => {
  test('is drawn in its place, with its title, its purpose and its controls', async () => {
    const html = await settled(<SectionBody sectionId="normal" text={NORMAL.text} />)
    assert.equal(count(html, /<section[^>]*aria-label="Figure: How \\mu and \\sigma shape the normal curve"/g), 1)
    assert.ok(html.includes('Lyceo figure'))
    assert.ok(html.includes('slides the curve'), 'the goal is on the page')
    assert.ok(html.includes('Predict first'), 'and so is what to predict')
    // The two sliders, with the specification's ranges, and the interval's two ends.
    const sliders = html.match(/<input[^>]*type="range"[^>]*>/g) ?? []
    assert.equal(sliders.length, 2)
    assert.match(sliders[0], /min="-3"/)
    assert.match(sliders[0], /max="3"/)
    assert.match(sliders[0], /step="0.5"/)
    assert.match(sliders[1], /min="0.75"/)
    assert.match(sliders[1], /value="1"/)
    const ends = html.match(/<div[^>]*role="slider"[^>]*>/g) ?? []
    assert.equal(ends.length, 2)
    assert.match(ends[0], /aria-label="Start of the shaded interval"/)
    assert.match(ends[0], /aria-valuenow="-1"/)
    assert.match(ends[1], /aria-valuenow="1"/)
    for (const end of ends) assert.match(end, /tabindex="0"/)
    // What it computed is on the page: the probability, the height of the peak, the two parameters.
    const tex = formulas(html)
    assert.ok(tex.includes('P(-1 \\le X \\le 1) = 0.6827'), tex.join(' | '))
    assert.ok(tex.includes('f(0) = 0.399'))
    assert.ok(tex.includes('\\mu = 0') && tex.includes('\\sigma = 1'))
    assert.ok(html.includes('Probability: the shaded area') && html.includes('Density: the height of the curve'))
    // The figure in words, for a screen reader, computed from the same numbers.
    assert.ok(html.includes('The shaded area covers from -1 to 1: probability 0.6827.'))
    assert.equal(count(html, />Reset</g), 1)
    assert.equal(count(html, />Expand</g), 1)
    assert.ok(!JSON_MARKS.test(html), `raw specification on the page: ${JSON_MARKS.exec(html)?.[0]}`)
  })

  test('the text before and after it is still the lesson, and keeps its reading anchors', async () => {
    const html = await settled(<SectionBody sectionId="normal" text={NORMAL.text} />)
    const anchors = [...html.matchAll(/data-block="(normal-b\d+)"/g)].map((m) => m[1])
    assert.deepEqual(anchors, ['normal-b1', 'normal-b2', 'normal-b3', 'normal-b4', 'normal-b5', 'normal-b6', 'normal-b7', 'normal-b8'])
    assert.ok(html.indexOf('make a prediction') < html.indexOf('aria-label="Figure:'))
    assert.ok(html.indexOf('aria-label="Figure:') < html.indexOf('Two things to take from it'))
  })

  test('the binary search tree is drawn with its search, its code and its controls', async () => {
    const html = await settled(<SectionBody sectionId="bst" text={BST.text} />)
    assert.equal(count(html, /<section[^>]*aria-label="Figure: Searching a tree for 60"/g), 1)
    // Seven nodes, each one a way to choose what to search for, and the root marked as where the search starts.
    const nodes = [...html.matchAll(/<g[^>]*role="button"[^>]*aria-label="Search for (-?\d+)"/g)].map((m) => Number(m[1]))
    assert.deepEqual(nodes, [50, 30, 70, 20, 40, 60, 80])
    assert.ok(html.includes('Searching for 60. Start at the root, 50.'))
    // The code, with the line the search is on.
    assert.equal(count(html, /<li[^>]*class="[^"]*whitespace-pre/g), 9)
    const current = html.match(/<li aria-current="step"[^>]*>.*?<\/li>/g) ?? []
    assert.equal(current.length, 1)
    assert.ok(current[0].includes('node = root'))
    for (const control of ['Back', 'Next', 'Play']) assert.equal(count(html, new RegExp(`>${control}</button>`, 'g')), 1, control)
    assert.match(html, /<button[^>]*disabled=""[^>]*>Back</)
    assert.equal(count(html, /<option value="(slow|normal|fast)"/g), 3)
    assert.equal(count(html, /type="radio"/g), 2)
    assert.ok(html.includes('Inserted as <span class="tabular-nums">20, 30, 40, 50, 60, 70, 80</span>'))
    assert.match(html, /<input[^>]*type="number"[^>]*value="60"/)
    assert.ok(html.includes('This tree has 3 levels, so no search in it needs more than 3.'))
    assert.ok(!JSON_MARKS.test(html), `raw specification on the page: ${JSON_MARKS.exec(html)?.[0]}`)
  })

  test('the gradient is drawn with its formulas, its numbers and its controls', async () => {
    const html = await settled(<SectionBody sectionId="gradient" text={GRADIENT.text} />)
    assert.equal(count(html, /<section[^>]*aria-label="Figure: The gradient of f\(x, y\) = x\^2 \+ y\^2"/g), 1)
    const tex = formulas(html)
    for (const formula of ['f(x, y) = x^2 + y^2', '\\nabla f(x, y) = \\left(2x,\\; 2y\\right)', '(1.5,\\, 1)', 'f = 3.25', '\\nabla f = (3,\\, 2)', '|\\nabla f| = 3.606'])
      assert.ok(tex.includes(formula), `${formula} is not among ${tex.join(' | ')}`)
    assert.ok(html.includes('drawn at a quarter of its length'))
    assert.ok(html.includes('at right angles to the level curve through it'))
    const sliders = html.match(/<input[^>]*type="range"[^>]*>/g) ?? []
    assert.equal(sliders.length, 2)
    assert.match(sliders[0], /aria-label="x of the point"/)
    assert.match(sliders[0], /min="-3"/)
    assert.match(sliders[0], /step="0.1"/)
    assert.match(sliders[0], /value="1.5"/)
    assert.equal(count(html, /type="checkbox"/g), 2)
    // The level curves and the arrow are there, and the shading has its canvas.
    assert.equal(count(html, /<canvas/g), 1)
    assert.ok(count(html, /stroke="#e2621f"/g) >= 2, 'the gradient arrow is drawn')
    assert.ok(!JSON_MARKS.test(html), `raw specification on the page: ${JSON_MARKS.exec(html)?.[0]}`)
  })

  test('the two views of the gradient are one figure: the switch is always there, and from above nothing of the surface shows', async () => {
    const html = await settled(<SectionBody sectionId="gradient" text={GRADIENT.text} />)
    assert.match(html, /<button[^>]*aria-pressed="true"[^>]*aria-label="Seen from above, in two dimensions"/)
    assert.match(html, /<button[^>]*aria-pressed="false"[^>]*aria-label="As a surface, in three dimensions"/)
    assert.ok(!/Reset view|Level plane through the point|data-surface|The surface straight above the arrow/.test(html))
  })

  test('the gradient opens as a surface when its specification says so, with the same formulas and numbers', async () => {
    const text = GRADIENT.text.replace('"show": { "curves": true, "field": false }', '"show": { "curves": true, "field": false, "surface": true, "plane": true }')
    assert.notEqual(text, GRADIENT.text)
    const html = await settled(<SectionBody sectionId="surface" text={text} />)
    assert.equal(count(html, /<section[^>]*aria-label="Figure: The gradient of f\(x, y\) = x\^2 \+ y\^2"/g), 1)
    assert.match(html, /<button[^>]*aria-pressed="true"[^>]*aria-label="As a surface, in three dimensions"/)
    // The same function, point and gradient as from above.
    const tex = formulas(html)
    for (const formula of ['f(x, y) = x^2 + y^2', '\\nabla f(x, y) = \\left(2x,\\; 2y\\right)', '(1.5,\\, 1)', 'f = 3.25', '\\nabla f = (3,\\, 2)', '|\\nabla f| = 3.606'])
      assert.ok(tex.includes(formula), `${formula} is not among ${tex.join(' | ')}`)
    // The surface has its canvas and can be turned from the keyboard; the view from above is not drawn as well.
    assert.equal(count(html, /<canvas[^>]*data-surface/g), 1)
    assert.equal(count(html, /<canvas/g), 1)
    assert.match(html, /<div[^>]*role="group"[^>]*aria-label="The function as a surface over the \(x, y\) plane\.[^"]*"[^>]*tabindex="0"/)
    // It says where the gradient lives, and what the plane is.
    assert.ok(html.includes('The gradient is an arrow of the'))
    assert.ok(html.includes('has no height of its own'))
    assert.ok(html.includes('The surface straight above the arrow'))
    assert.ok(html.includes('The level plane at the point’s height'))
    assert.ok(html.includes('on the plane and at their heights on the surface'))
    // Its controls: the point's two sliders, the three switches (the plane among them, on), and the view put back.
    assert.equal(count(html, /<input[^>]*type="range"[^>]*>/g), 2)
    assert.equal(count(html, /type="checkbox"/g), 3)
    assert.match(html, /<input[^>]*type="checkbox"[^>]*checked=""[^>]*\/>\s*Level plane through the point/)
    assert.match(html, /<button[^>]*disabled=""[^>]*>Reset view<\/button>/)
    // The two handles that move the point, one on the plane and one on the surface.
    assert.equal(count(html, /data-handle="(surface|plane)"/g), 2)
    assert.ok(!JSON_MARKS.test(html), `raw specification on the page: ${JSON_MARKS.exec(html)?.[0]}`)
    // In words, for Ask Lyceo and a screen reader: the view is named, and so is where the arrow lies.
    assert.ok(html.includes('It is drawn as a surface standing over the (x, y) plane'))
    assert.ok(html.includes('A level plane at height 3.25 cuts the surface along the level curve through the point.'))
  })

  test('a still figure can still be turned, but its point has no handles', async () => {
    const text = GRADIENT.text
      .replace('"show": { "curves": true, "field": false }', '"show": { "surface": true }')
      .replace('"controls": ["point", "curves", "field"]', '"controls": []')
    const html = await settled(<SectionBody sectionId="still" text={text} />)
    assert.equal(count(html, /<canvas[^>]*data-surface/g), 1)
    assert.equal(count(html, /data-handle=/g), 0)
    assert.equal(count(html, /<input[^>]*type="range"[^>]*>/g), 0)
    assert.ok(html.includes('Drag the picture to turn the surface.'))
    // The plane is the view's own switch, like the turn.
    assert.equal(count(html, /type="checkbox"/g), 1)
  })

  test('every figure of the gallery draws', async () => {
    for (const sample of [...SAMPLES, ...VARIANTS]) {
      const html = await settled(<SectionBody sectionId={sample.id} text={sample.text} />)
      assert.equal(count(html, /<section[^>]*aria-label="Figure: /g), 1, sample.id)
      assert.equal(count(html, /role="note"/g), 0, sample.id)
      assert.ok(!JSON_MARKS.test(html), `${sample.id}: ${JSON_MARKS.exec(html)?.[0]}`)
    }
  })
})

describe('while a section is being written', () => {
  test('at every point of its arrival the page draws without error and shows no specification', () => {
    for (const { id, text } of SAMPLES) {
      const from = text.indexOf(':::figure')
      const to = text.indexOf(':::', from + 3) + 3
      let held = 0
      for (let i = 0; i <= text.length; i += i > from - 20 && i < to + 20 ? 1 : 11) {
        const html = atOnce(<SectionBody sectionId="live" text={text.slice(0, i)} writing />)
        assert.ok(!JSON_MARKS.test(html), `${id} after ${i} characters: ${JSON_MARKS.exec(html)?.[0]}`)
        if (html.includes('Drawing the figure')) held++
      }
      // From the moment its opening fence is whole until its closing fence is.
      assert.ok(held >= to - from - ':::figure'.length - ':::'.length, `${id}: the figure’s place was held all the while its block arrived (${held} of ${to - from})`)
    }
  })

  test('a block that never got its end is drawn once the writing is over, not held forever', async () => {
    const cut = NORMAL.text.slice(0, NORMAL.text.indexOf(':::', NORMAL.text.indexOf(':::figure') + 3))
    assert.ok(atOnce(<SectionBody sectionId="cut" text={cut} writing />).includes('Drawing the figure'))
    const html = await settled(<SectionBody sectionId="cut" text={cut} />)
    assert.equal(count(html, /<section[^>]*aria-label="Figure: /g), 1)
    // Cut in the middle of the object instead, it can't be drawn: a quiet line, and still no specification.
    const midway = await settled(<SectionBody sectionId="cut" text={cut.slice(0, cut.indexOf('"sd"'))} />)
    assert.equal(count(midway, /role="note"/g), 1)
    assert.ok(!JSON_MARKS.test(midway))
  })
})

describe('a figure that can’t be drawn', () => {
  test('leaves a quiet line and the lesson around it, and says nothing of why', async () => {
    for (const [i, broken] of BROKEN.entries()) {
      const html = await settled(<SectionBody sectionId={`refused-${i}`} text={broken.text} />)
      const drawn = broken.why === null
      assert.equal(count(html, /role="note"/g), drawn ? 0 : 1, broken.name)
      assert.equal(count(html, /<section[^>]*aria-label="Figure: /g), drawn ? 1 : 0, broken.name)
      assert.ok(!JSON_MARKS.test(html), `${broken.name}: ${JSON_MARKS.exec(html)?.[0]}`)
      if (!drawn) {
        assert.ok(html.includes('A figure belongs here, but Lyceo couldn’t draw it.'))
        assert.ok(!/standard deviation is above|rocket_launch|Unrecognized|script/.test(html), 'the reason is for the log')
      }
    }
    const kept = await settled(<SectionBody sectionId="r" text={BROKEN[0].text} />)
    assert.ok(kept.includes('The paragraph before the figure stays.') && kept.includes('And so does the paragraph after it.'))
  })

  test('whatever a specification says is drawn as text, never as markup', async () => {
    const markup = BROKEN.find((b) => b.name === 'Markup written into a title')
    assert.ok(markup)
    const html = await settled(<SectionBody sectionId="m" text={markup.text} />)
    assert.ok(html.includes('&lt;b&gt;not bold&lt;/b&gt;'))
    assert.equal(count(html, /<img/g), 0)
    assert.equal(count(html, /<b>/g), 0)
    // The tag is on the page only as the escaped text it is: in the heading and in the figure's name.
    assert.ok(count(html, /onerror=alert/g) > 0)
    assert.equal(count(html, /onerror=alert/g), count(html, /&lt;img src=x onerror=alert\(1\)&gt;/g))
  })

  test('a failure while drawing is caught, and a failed download offers to load the page again', () => {
    assert.deepEqual(FigureBoundary.getDerivedStateFromError(new Error('boom')), { failed: true, download: false })
    const chunk = Object.assign(new Error('Failed to load chunk /_next/static/chunks/abc.js from module 12'), { name: 'ChunkLoadError' })
    assert.deepEqual(FigureBoundary.getDerivedStateFromError(chunk), { failed: true, download: true })
    assert.equal(isDownloadFailure(new Error('Loading chunk 42 failed.')), true)
    assert.equal(isDownloadFailure(new TypeError('Failed to fetch dynamically imported module: https://x/y.js')), true)
    assert.equal(isDownloadFailure(new TypeError('x is not a function')), false)
    assert.equal(isDownloadFailure('text'), false)
    assert.ok(!atOnce(<FigureUnavailable />).includes('<button'))
    assert.ok(atOnce(<FigureUnavailable onReload={() => {}} />).includes('Load the page again'))
  })

  test('in an answer or a side note, where there is no room to draw one, it is still never text', () => {
    const html = atOnce(<RichText text={`Here is the idea.\n\n:::figure\n{"type":"normal_distribution","v":1}\n:::\n\nAnd the rest.`} />)
    assert.ok(html.includes('Here is the idea.') && html.includes('And the rest.'))
    assert.equal(count(html, /role="note"/g), 1)
    assert.ok(!JSON_MARKS.test(html))
  })
})

describe('the place a figure takes', () => {
  test('is held at the height of its kind, from the text of its block alone', async () => {
    const held = async (text: string) => /<div class="lw-figure-slot" data-figure-held="(\d+)" style="min-height:(\d+)px">/.exec(await settled(<SectionBody sectionId="s" text={text} />))?.slice(1)
    assert.deepEqual(await held(NORMAL.text), ['740', '740'])
    assert.deepEqual(await held(BST.text), ['690', '690'])
    assert.deepEqual(await held(GRADIENT.text), ['800', '800'])
    // The same function opened as a surface is taller, and its place says so before any figure code is there.
    assert.deepEqual(await held(VARIANTS.find((v) => v.id === 'gradient-surface')!.text), ['920', '920'])
  })

  test('while a figure is still arriving its place is held the same way, as soon as its kind is known', () => {
    const upTo = (mark: string) => NORMAL.text.slice(0, NORMAL.text.indexOf(mark) + mark.length)
    const before = atOnce(<SectionBody sectionId="s" text={upTo(':::figure')} writing />)
    assert.match(before, /<div class="lw-figure-slot" data-figure-held="240" style="min-height:240px">/, 'no kind yet: room for a line')
    const known = atOnce(<SectionBody sectionId="s" text={upTo('"normal_distribution"')} writing />)
    assert.match(known, /<div class="lw-figure-slot" data-figure-held="740" style="min-height:740px">/)
    assert.equal(count(known, /aria-label="Drawing the figure"/g), 1)
    assert.ok(!JSON_MARKS.test(known), 'nothing of the specification is on the page, not even its kind')
  })

  test('the figure fills the place it is given, and a line that stands for a figure does not', async () => {
    const drawn = await settled(<SectionBody sectionId="s" text={NORMAL.text} />)
    assert.match(drawn, /<div class="lw-figure-slot"[^>]*><div class="lw-figure-place"><section class="lw-figure-frame"/)
    const refused = await settled(<SectionBody sectionId="s" text={BROKEN[0].text} />)
    assert.match(refused, /<div class="lw-figure-slot"[^>]*><p role="note" class="lw-figure-missing">/)
  })
})

describe('more than two figures in a section', () => {
  const spec = (title: string) => `:::figure\n{"type":"normal_distribution","v":1,"title":"${title}","goal":"See the mean move.","mean":{"value":0,"min":-3,"max":3,"step":0.5},"sd":{"value":1,"min":0.5,"max":2.5,"step":0.25},"controls":["mean"]}\n:::`
  const text = ['Before.', spec('First'), 'Between.', spec('Second'), ':::example In a box', 'Set-up.', spec('Third'), ':::', 'After.', spec('Fourth')].join('\n\n')

  test('the first two are drawn, and each one past them is a quiet line in its place', async () => {
    const html = await settled(<SectionBody sectionId="s" text={text} />)
    assert.deepEqual([...html.matchAll(/aria-label="Figure: (\w+)"/g)].map((m) => m[1]), ['First', 'Second'])
    assert.equal(count(html, /class="lw-figure-slot"/g), 2)
    assert.equal(count(html, /<div data-block="[^"]+" data-section="s" class="lw-figure" data-figure-over-limit=""><p role="note" class="lw-figure-missing">A figure belongs here/g), 2)
    // The text around all four is whole, in order, and the places stay places a reader can be at.
    for (const words of ['Before.', 'Between.', 'Set-up.', 'After.']) assert.ok(html.includes(`>${words}</p>`), words)
    assert.equal(count(html, /class="lw-figure"/g), 4)
    assert.ok(!/Third|Fourth/.test(html) && !JSON_MARKS.test(html), 'nothing of a figure that is not drawn reaches the page')
  })

  test('a figure past the limit that is still arriving holds no place and shows nothing', () => {
    const arriving = text.slice(0, text.lastIndexOf('"goal"'))
    const html = atOnce(<SectionBody sectionId="s" text={arriving} writing />)
    assert.equal(count(html, /data-figure-over-limit=""/g), 2)
    assert.equal(count(html, /A figure belongs here/g), 1, 'the third is complete and says so; the fourth says nothing until it is')
    assert.match(html, /data-figure-over-limit=""><\/div><\/div>$/)
  })

  test('two figures are simply two figures', async () => {
    const two = await settled(<SectionBody sectionId="s" text={['Before.', spec('First'), spec('Second'), 'After.'].join('\n\n')} />)
    assert.equal(count(two, /aria-label="Figure: /g), 2)
    assert.ok(!two.includes('data-figure-over-limit') && !two.includes('A figure belongs here'))
  })
})

describe('less motion, for whoever asked for it', () => {
  test('the tree fades what a comparison rules out, and stops fading under reduced motion', async () => {
    const html = await settled(<SectionBody sectionId="bst" text={BST.text} />)
    const nodes = html.match(/<g[^>]*aria-label="Search for -?\d+"[^>]*>/g) ?? []
    assert.equal(nodes.length, 7)
    for (const node of nodes) {
      assert.match(node, /class="transition-opacity duration-200 motion-reduce:transition-none /)
      assert.ok(!/style="[^"]*transition/.test(node), 'no transition written on the element itself, where the preference could not reach it')
    }
    const edges = html.match(/<line[^>]*class="transition-\[opacity,stroke\][^"]*"/g) ?? []
    assert.ok(edges.length >= 6 && edges.every((e) => e.includes('motion-reduce:transition-none')))
  })

  test('nothing in a figure eases without saying when to stop', async () => {
    const pages = await Promise.all([NORMAL, BST, GRADIENT, ...VARIANTS].map((s) => settled(<SectionBody sectionId={s.id} text={s.text} />)))
    for (const html of pages) {
      assert.ok(!/style="[^"]*\btransition\s*:/.test(html), 'an inline transition ignores the preference')
      // A class that eases a shape or a size says what to do under reduced motion; colour alone may change.
      for (const cls of html.match(/class="[^"]*\b(?:transition-opacity|transition-transform|transition-\[[^\]]*\]|animate-[a-z]+)[^"]*"/g) ?? [])
        assert.ok(/motion-reduce:(?:transition-none|animate-none)/.test(cls), cls)
    }
  })
})

describe('a lesson without figures', () => {
  test('draws no part of the figure system', () => {
    const html = atOnce(<SectionBody sectionId="plain" text={PLAIN.text} />)
    assert.ok(!/Figure|Drawing the figure|role="note"|role="slider"/.test(html))
    assert.equal(count(html, /data-block="plain-b\d+"/g), 7)
    assert.ok(html.includes('Standardizing'))
    // Asking for the section whole or as it arrives changes nothing when there is no figure in it.
    assert.equal(atOnce(<SectionBody sectionId="plain" text={PLAIN.text} writing />), html)
  })
})

describe('the figure’s frame', () => {
  const frame = (props: Partial<Parameters<typeof FigureFrame>[0]> = {}) =>
    atOnce(
      <FigureFrame title="The curve of $\sigma$" goal="See it move." description="As it stands." changed={false} onReset={() => {}} expanded={false} {...props}>
        <div>plot</div>
      </FigureFrame>,
    )

  test('says whose the figure is: Lyceo’s own, or built on values from named pages, never the lecture’s drawing', () => {
    const own = frame()
    assert.ok(own.includes('Lyceo figure') && !own.includes('values from'))
    assert.ok(own.includes('It isn’t taken from your lecture.'))
    const one = frame({ pages: [12] })
    assert.ok(one.includes('Lyceo figure · values from p. 12'))
    const two = frame({ pages: [3, 4] })
    assert.ok(two.includes('Lyceo figure · values from pp. 3, 4'))
    assert.ok(two.includes('doesn’t reproduce a drawing from your lecture'))
    for (const html of [own, one, two]) assert.ok(!/from your lecture<|From your lecture/.test(html))
  })

  test('offers its actions only where they do something', () => {
    const plain = frame()
    assert.ok(!plain.includes('Ask about this') && !plain.includes('>Expand<'))
    assert.match(plain, /<button[^>]*disabled=""[^>]*>Reset</)
    const full = frame({ onAsk: () => {}, onExpand: () => {}, changed: true, look: 'Predict first.' })
    assert.ok(full.includes('Ask about this') && full.includes('>Expand<') && full.includes('Predict first.'))
    assert.ok(!/<button[^>]*disabled=""[^>]*>Reset</.test(full))
    const larger = frame({ expanded: true, onExpand: () => {}, onClose: () => {} })
    assert.ok(larger.includes('Close the larger view') && !larger.includes('>Expand<'))
  })

  test('names the figure for a screen reader and keeps its description on the page', () => {
    const html = frame()
    assert.match(html, /<section[^>]*aria-label="Figure: The curve of \\sigma"/)
    assert.match(html, /<p class="sr-only" aria-live="polite">As it stands\.<\/p>/)
    // The title's formula is drawn by KaTeX, where capitals from the heading's style can't reach it.
    assert.ok(html.includes('class="katex"'))
  })
})
