import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { RichText, SectionBody } from '../../app/components/learn/LessonDocument'
import { LESSONS } from '../../app/dev/reading/lessons'
import { blockIds, parseSection } from '../../app/lib/written-lesson'

// The Learning Workspace draws a lesson from a few classes (app/components/learn/workspace.css): one per kind of
// block, by which it is spaced and given its width. If the page stopped putting one of them on, that kind of block
// would quietly lose its look; these say which they are, and that every block a reader can be at still carries its
// place for the reading position.

const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
const lesson = (id: string) => LESSONS.find((l) => l.id === id)!
const page = (id: string) =>
  renderToStaticMarkup(
    <>
      {lesson(id).sections.map((s) => (
        <SectionBody key={s.id} sectionId={s.id} text={s.text} onAsk={() => {}} />
      ))}
    </>,
  )

describe('a lesson drawn in the Learning Workspace', () => {
  test('a box says what kind it is in words, then its own title', () => {
    const html = renderToStaticMarkup(
      <SectionBody
        sectionId="s1"
        text={[':::definition Median', 'The middle value.', ':::', '', ':::note', 'Not the mean.', ':::', '', ':::example Lyceo example: five numbers', 'Sort them.', ':::takeaways', '- Sort first.', ':::', ':::'].join('\n')}
      />,
    )
    assert.equal(count(html, /<section data-box="definition" data-box-titled="" class="lw-box /g), 1)
    assert.equal(count(html, /<section data-box="note" class="lw-box /g), 1, 'a box without a title carries no "titled" mark')
    assert.equal(count(html, /<section data-box="example" data-box-titled="" class="lw-box /g), 1)
    assert.ok(html.includes('<span class="lw-box-kind">Definition</span><span class="lw-box-name">Median</span>'))
    assert.ok(html.includes('<span class="lw-box-kind">Watch out</span></h3>'), 'without a title of its own, the kind is the title')
    // An example of Lyceo's own says so where a lecture's example says "Example".
    assert.match(html, /<span class="lw-box-kind" title="[^"]+">Lyceo example<\/span><span class="lw-box-name">five numbers<\/span>/)
    assert.ok(html.includes('aria-label="Lyceo example: five numbers"') && html.includes('aria-label="Median"') && html.includes('aria-label="Watch out"'))
    assert.equal(count(html, /<aside class="lw-box-aside" aria-label="Key takeaways">/g), 1, "an example's takeaways are a note at its end")
    assert.ok(!/uppercase|tracking-\[/.test(html), 'no capitals: a title reads as a title')
  })

  test('every kind of box of the lessons is marked', () => {
    const html = LESSONS.map((l) => page(l.id)).join('')
    for (const kind of ['definition', 'theorem', 'example', 'note', 'takeaways', 'practice']) assert.ok(html.includes(`data-box="${kind}"`), kind)
    assert.equal(count(html, /<section data-box="practice" class=/g), 3, 'the three questions to try have no title of their own')
  })

  test('each kind of block carries the class it is spaced and sized by', () => {
    const html = page('computing') + page('probability')
    assert.ok(count(html, /<p data-block="[^"]+" data-section="[^"]+" class="lesson-text lw-p"/g) > 20, 'paragraphs')
    assert.ok(count(html, /<(?:ul|ol) data-block="[^"]+" data-section="[^"]+"(?: start="\d+")? class="lesson-text lw-list"/g) >= 4, 'lists')
    assert.ok(count(html, /<h3 data-block="[^"]+" data-section="[^"]+" class="lw-h3"/g) >= 4, 'subheadings')
    assert.equal(count(html, /<pre data-block="[^"]+" data-section="[^"]+" class="lw-code">/g), 1, 'code')
    assert.ok(count(html, /<div data-block="[^"]+" data-section="[^"]+" class="lw-table"><table>/g) >= 3, 'a table sits in a wrapper that can scroll')
    assert.ok(count(html, /<div data-block="[^"]+" data-section="[^"]+" class="lw-math"><div class="lesson-math">/g) >= 5, 'displayed formulas, without a frame')
    assert.equal(count(html, /<div data-block="[^"]+" data-section="[^"]+" class="lw-figure">/g), 2, 'a figure in each lesson')
    // Nothing of the look that came before: no serif text, no parchment frames.
    assert.ok(!/font-display|bg-parchment|#f8efe1|#fffaf3/.test(html))
  })

  test('a section is one flow, and the styles reach it wherever it is drawn', () => {
    const html = renderToStaticMarkup(<SectionBody sectionId="s1" text={'One.\n\nTwo.'} />)
    assert.match(html, /^<div class="lw lw-flow"><p /)
  })

  test('every block a reader can be at carries its place', () => {
    for (const l of LESSONS)
      for (const s of l.sections) {
        const html = renderToStaticMarkup(<SectionBody sectionId={s.id} text={s.text} />)
        const drawn = [...html.matchAll(/data-block="([^"]+)" data-section="([^"]+)"/g)]
        const expected = blockIds(parseSection(s.id, s.text))
        // A box is one place (its header); what is inside it has places of its own. Takeaways beside an example are
        // part of the example's place.
        for (const [, id, section] of drawn) {
          assert.equal(section, s.id)
          assert.ok(expected.includes(id), `${l.id} ${s.id}: ${id} is not a block of the section`)
        }
        assert.equal(new Set(drawn.map((d) => d[1])).size, drawn.length, `${l.id} ${s.id}: each place is drawn once`)
        assert.ok(drawn.length >= expected.length * 0.6 && drawn.length >= 1, `${l.id} ${s.id}: ${drawn.length} of ${expected.length} blocks carry a place`)
      }
  })

  test("an answer of Ask Lyceo is the same text, smaller, with no places in it", () => {
    const html = renderToStaticMarkup(<RichText text={lesson('computing').asked[lesson('computing').asked.length - 1].content} />)
    assert.match(html, /^<div class="lw lw-answer">/)
    assert.ok(!html.includes('data-block'))
    assert.ok(html.includes('<pre class="lw-code">') && html.includes('def insert(root, key):'), 'code in an answer')
    const boxed = renderToStaticMarkup(<RichText text={':::note Careful\nA box in an answer is its title and a rule.\n:::'} />)
    assert.ok(boxed.includes('<div class="lw-note"><p class="lw-note-title">Careful</p>'))
  })
})

describe("the parts of a lecture's page", () => {
  let parts: typeof import('../../app/components/learn/LessonParts')
  before(async () => {
    // The breadcrumbs' module makes the browser's client as it loads. Nothing here ever uses it: a stand-in address
    // and key are enough for the page to be drawn.
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    parts = await import('../../app/components/learn/LessonParts')
  })

  test('a section: its title is a place of its own, and asking about it is a mark with a name', () => {
    const { LessonSection } = parts
    const html = renderToStaticMarkup(
      <LessonSection id="s2" title="The density" onAsk={() => {}}>
        <p>Body.</p>
      </LessonSection>,
    )
    assert.match(html, /^<section aria-labelledby="s2-title" class="group\/box">/)
    assert.ok(html.includes('<h2 id="s2-title" data-block="s2-title" data-section="s2" class="lw-h2">The density</h2>'))
    assert.match(html, /<button type="button" aria-label="Ask about this: The density" class="lw-ask [^"]*"><svg[\s\S]*?<\/svg><span aria-hidden="true">Ask about this<\/span><\/button>/)
    assert.ok(!renderToStaticMarkup(<LessonSection id="s3" title="Not written yet">{null}</LessonSection>).includes('<button'), 'nothing to ask about before it has text')
    assert.ok(renderToStaticMarkup(<LessonSection id="s3" title="Being read" fill>{null}</LessonSection>).includes('min-height:calc(100dvh - 15rem)'))
  })

  test('the header: the title on its own line, the progress in words for a screen reader', () => {
    const { LessonHeader, LessonProgress } = parts
    const html = renderToStaticMarkup(
      <LessonHeader kicker="Lecture 7 of 24" title="The normal distribution" trail={<span>My Academy</span>} actions={<button type="button">More</button>}>
        <LessonProgress done={2} total={5} minutesLeft={9} depth="medium" onDepth={() => {}} note="New sections will be written at High." />
      </LessonHeader>,
    )
    assert.match(html, /^<header class="lw-measure">/)
    assert.ok(html.includes('<p class="lw-kicker mt-4">Lecture 7 of 24</p><h1 class="lw-title mt-1.5">The normal distribution</h1>'))
    assert.match(html, /role="progressbar" aria-label="Lesson progress" aria-valuemin="0" aria-valuemax="5" aria-valuenow="2" aria-valuetext="2 of 5 sections read"><div style="width:40%"><\/div>/)
    assert.ok(html.includes('9 min') && html.includes(' left in this lecture'))
    assert.ok(html.includes('role="radiogroup"') && count(html, /role="radio"/g) === 3, 'the depth is still a choice of three')
    assert.ok(html.includes('aria-live="polite">New sections will be written at High.</p>'))
    // The controls sit at the end of the first line, so the title never shares its line with them.
    assert.ok(html.indexOf('<button type="button">More</button>') < html.indexOf('<h1 '))
  })

  test('the sheet, the sections and a line of the page', () => {
    const { LessonSheet, LessonSections, LessonLine, LessonNotice } = parts
    const html = renderToStaticMarkup(
      <LessonSheet>
        <LessonSections>
          <LessonLine role="alert">It failed.</LessonLine>
          <LessonNotice>Still reading.</LessonNotice>
        </LessonSections>
      </LessonSheet>,
    )
    assert.match(html, /^<div class="lw relative [^"]*"><div class="lw-column"><div class="lw-sections">/)
    assert.ok(html.includes('<div class="lw-measure " role="alert">It failed.</div>'))
    assert.ok(html.includes('<div class="lw-measure"><div class="lw-notice">Still reading.</div></div>'))
  })
})

describe('Ask Lyceo beside a lesson', () => {
  let html = ''
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    const { AskPanel } = await import('../../app/components/learn/AskPanel')
    html = renderToStaticMarkup(
      <AskPanel lectureId={0} initial={lesson('computing').asked} context={null} setContext={() => {}} titles={{ c3: 'Why the shape of the tree decides the cost' }} reading={null} onClose={() => {}} />,
    )
  })

  test('the panel, its title and its conversation', () => {
    assert.equal(count(html, /<section[^>]*aria-labelledby="ask-title"/g), 1)
    assert.equal(count(html, /<h2[^>]*id="ask-title"/g), 1)
    assert.equal(count(html, /aria-live="polite"/g), 1)
  })

  test("a student's question and Lyceo's answer", () => {
    const answers = lesson('computing').asked.filter((m) => m.role === 'lyceo').length
    assert.equal(count(html, /<div class="lw lw-answer">/g), answers, "the text of each of Lyceo's answers")
    assert.ok(html.includes('<pre class="lw-code">') && html.includes('def insert(root, key):'), 'code in an answer')
  })
})
