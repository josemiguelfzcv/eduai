import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { RichText, SectionBody } from '../../app/components/learn/LessonDocument'
import { LESSONS } from '../../app/dev/reading/lessons'
import { blockIds, parseSection } from '../../app/lib/written-lesson'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const readSource = (path: string) => readFileSync(join(import.meta.dirname, '../..', path), 'utf8')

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

  test('an example the lesson says is the lecture’s own carries that label, apart from its title', () => {
    const html = renderToStaticMarkup(
      <SectionBody sectionId="s1" text={[':::example From your lecture: the tree searched for 60', 'It compares with 50, 70 and 60 (p. 6).', ':::', '', ':::example The exam scores', 'Plain.', ':::'].join('\n')} />,
    )
    assert.match(html, /<span class="lw-box-kind" title="An example your lecture itself uses\.">From your lecture<\/span><span class="lw-box-name">the tree searched for 60<\/span>/)
    assert.ok(html.includes('aria-label="From your lecture: the tree searched for 60"'))
    // An example that says nothing either way is an example, as in every lesson written before.
    assert.ok(html.includes('<span class="lw-box-kind">Example</span><span class="lw-box-name">The exam scores</span>'))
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
    assert.match(html, /^<div class="lw lw-sheet relative [^"]*"><div class="lw-column"><div class="lw-sections">/)
    assert.ok(html.includes('<div class="lw-measure " role="alert">It failed.</div>'))
    assert.ok(html.includes('<div class="lw-measure"><div class="lw-notice">Still reading.</div></div>'))
  })
})

describe('Ask Lyceo beside a lesson', () => {
  let html = ''
  let empty = ''
  const asked = lesson('probability').asked
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    const { AskPanel } = await import('../../app/components/learn/AskPanel')
    const titles = Object.fromEntries(lesson('probability').sections.map((s) => [s.id, s.title]))
    html = renderToStaticMarkup(<AskPanel lectureId={0} initial={asked} context={{ sectionId: 'p2' }} setContext={() => {}} titles={titles} reading={() => 'p2'} onClose={() => {}} />)
    empty = renderToStaticMarkup(<AskPanel lectureId={0} initial={[]} context={null} setContext={() => {}} titles={titles} reading={null} onClose={() => {}} />)
  })

  test('the panel is drawn in the workspace, with one line of header and no description', () => {
    assert.match(html, /^<section aria-labelledby="ask-title" class="lw lw-ask-panel flex h-full min-w-0 flex-col"><header class="flex h-\[52px\] /)
    assert.equal(count(html, /<h2 id="ask-title"[^>]*>Ask Lyceo<\/h2>/g), 1)
    const header = /<header[\s\S]*?<\/header>/.exec(html)![0]
    assert.ok(!/<p\b/.test(header), 'no paragraph under the title')
    assert.ok(!html.includes('A course assistant'))
    assert.ok(header.includes('aria-label="Conversation options"') && header.includes('aria-label="Close Ask Lyceo"'))
    assert.ok(!/font-display|#fbf4eb|#fffbf6|bg-sage|bg-parchment/.test(html), 'none of the classic panel is left')
  })

  test("a question is a bubble on the right, with the passage it was about; an answer is plain text, without a card", () => {
    const questions = asked.filter((m) => m.role === 'student')
    const answers = asked.filter((m) => m.role === 'lyceo')
    assert.equal(count(html, /<div class="flex flex-col items-end"><div class="max-w-\[90%\] rounded-\[14px\] bg-\[#eef0ea\] /g), questions.length)
    assert.equal(count(html, /<span class="sr-only">You asked: <\/span>/g), questions.length, 'a screen reader hears whose words they are')
    assert.equal(count(html, /<div class="lw lw-answer">/g), answers.length, "the text of each of Lyceo's answers")
    assert.equal(count(html, /<svg[^>]*width="20"[^>]*><\/svg> Lyceo<\/p>|<\/svg> Lyceo<\/p>/g), answers.length, 'each answer starts with the laurel and the name, on one line')
    // No surface around an answer: after the name comes the text itself.
    assert.equal(count(html, /<\/svg> Lyceo<\/p><div class="mt-2"><div class="lw lw-answer">/g), answers.length)
    assert.ok(!html.includes('shadow-[0_1px_3px') && !html.includes('#eee4d4'))
    // The passage a question was about is quoted in its bubble, by its section's title or by its words.
    const withContext = questions.filter((m) => m.context?.sectionId || m.context?.quote).length
    assert.ok(withContext >= 1)
    assert.equal(count(html, /<p class="mb-1\.5 line-clamp-3 border-l-2 /g), withContext)
    assert.ok(html.includes('About the section </span><span class="italic">“'))
  })

  test('the conversation scrolls on its own, and what is being asked about sits over the box', () => {
    assert.equal(count(html, /<div class="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain [^"]*" aria-live="polite">/g), 1)
    assert.ok(html.includes('aria-label="Remove the passage"'), 'the passage about to be asked about, with a way to drop it')
    assert.ok(html.includes('placeholder="Ask a question…"') && html.includes('aria-label="Your question"'))
    assert.match(html, /<button type="submit" disabled="" aria-label="Send"/, 'nothing to send yet')
    assert.match(html, /<button type="button" title="Ask about the section you&#x27;re reading"/)
  })

  test('with nothing asked yet it says how to ask, in one short note', () => {
    assert.ok(empty.includes('Ask anything about this lecture.'))
    assert.equal(count(empty, /lw-answer/g), 0)
    assert.match(empty, /<button type="button" disabled="" title="Ask about the section you&#x27;re reading"/, 'no lesson to read, so no section to ask about')
  })
})

describe("Ask Lyceo's width", () => {
  let shell: typeof import('../../app/components/shell/Shell')
  let store: typeof import('../../app/components/shell/store')
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    shell = await import('../../app/components/shell/Shell')
    store = await import('../../app/components/shell/store')
  })

  test('opens at about 310 px and can be dragged between 280 and 480', () => {
    assert.deepEqual({ ...shell.ASK }, { width: 312, min: 280, max: 480, step: 16 })
    assert.ok(shell.ASK.width >= 300 && shell.ASK.width <= 320)
  })

  test('a remembered width is a whole number inside the range, whatever was stored', () => {
    const { within } = store
    assert.equal(within(312, 280, 480), 312)
    assert.equal(within(100, 280, 480), 280)
    assert.equal(within(9000, 280, 480), 480)
    assert.equal(within(333.6, 280, 480), 334)
    assert.equal(within(Number('wide'), 280, 480), null)
    assert.equal(within(Infinity, 280, 480), null)
    // Drawn without a browser (no storage to read): the usual width.
    let seen = 0
    const Probe = () => {
      seen = store.usePreferenceNumber('lyceo.learn.ask.width', 312, 280, 480)[0]
      return null
    }
    renderToStaticMarkup(<Probe />)
    assert.equal(seen, 312)
  })

  test('its edge is a separator a keyboard can move, and says how wide the panel is', () => {
    const html = renderToStaticMarkup(<shell.AsideEdge width={340} onDrag={() => {}} onSet={() => {}} />)
    assert.match(html, /^<div role="separator" aria-orientation="vertical" aria-label="Width of Ask Lyceo" aria-controls="ask-lyceo" aria-valuemin="280" aria-valuemax="480" aria-valuenow="340" aria-valuetext="340 pixels wide" tabindex="0"/)
    assert.ok(html.includes('cursor-col-resize') && html.includes('touch-none'))
    // It sits over the panel's left edge: half on the page, half on the panel.
    assert.ok(html.includes('right:334px'))
    assert.ok(html.includes('motion-reduce:transition-none'))
  })

  test('the page column changes width in one step: nothing eases the width of the panel', () => {
    const source = readSource('app/components/shell/Shell.tsx')
    const aside = source.slice(source.indexOf('id="ask-lyceo"'), source.indexOf('{aside}'))
    assert.ok(!/transition-\[width|transition-all/.test(aside), 'no eased width')
    assert.match(aside, /style=\{\{ width: asideVisible \? asideWidth : 0 \}\}/)
    assert.match(aside, /transition-opacity duration-200 motion-reduce:transition-none/)
    // Folded away it stays on the page (so the conversation, its scroll and a question being typed are kept), unreachable.
    assert.match(aside, /aria-hidden=\{!asideVisible\}\s+inert=\{!asideVisible\}/)
  })
})

describe('the reading position', () => {
  let hook: typeof import('../../app/components/learn/useReadingPosition')
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    hook = await import('../../app/components/learn/useReadingPosition')
  })

  test('only a place is taken for a place, whatever a device or a server holds', () => {
    const { isAnchor } = hook
    assert.ok(isAnchor({ section: 's2', block: 's2-b3', offset: 0.4 }))
    assert.ok(isAnchor({ section: 's2', block: 's2-title', offset: 0 }) && isAnchor({ section: 's2', block: 's2-b9', offset: 1 }))
    for (const junk of [null, undefined, 'text', 42, [], {}, { section: 's2' }, { section: 5, block: null, offset: 0 }, { section: 's2', block: 's2-b3', offset: '0.4' }, { section: 's2', block: 's2-b3', offset: NaN }, { section: 's2', block: 's2-b3', offset: -1 }, { section: 's2', block: 's2-b3', offset: 7 }])
      assert.ok(!isAnchor(junk), JSON.stringify(junk))
  })

  test('the hook draws nothing and needs no browser to be rendered', () => {
    const { useReadingPosition } = hook
    let goTo: unknown
    const Probe = () => {
      goTo = useReadingPosition({ scrollRef: { current: null }, contentRef: { current: null }, storageKey: null, saved: null, ready: true }).goTo
      return <p>ok</p>
    }
    assert.equal(renderToStaticMarkup(<Probe />), '<p>ok</p>')
    assert.equal(typeof goTo, 'function')
  })

  test('the place is put back before the first paint, held on every change of size, and the browser is asked to leave it alone', () => {
    const source = readSource('app/components/learn/useReadingPosition.ts')
    assert.match(source, /useBeforePaint\(\(\) => \{\s+if \(!ready \|\| restored\.current\) return/, 'the first restore is a layout effect: the lesson is never seen at its top first')
    assert.match(source, /new ResizeObserver\(hold\)\s+for \(let el: HTMLElement \| null = content; el && el !== scroll; el = el\.parentElement\) observer\.observe\(el\)/, 'the lesson and everything it sits in are watched')
    assert.match(source, /scroll\.style\.overflowAnchor = 'none'/)
    assert.match(source, /scroll\.style\.overflowAnchor = anchoring/, 'and given back when the lesson is left')
    // A block that is gone falls back to the start of its section.
    assert.match(source, /blocks\.find\(\(b\) => b\.id === `\$\{a\.section\}-title`\)/)
    // Both pages that show a lesson hold the place; only the lecture's page remembers it.
    assert.match(readSource('app/components/learn/LessonView.tsx'), /useReadingPosition\(\{\s+scrollRef,\s+contentRef,\s+storageKey: `lyceo\.lesson\.\$\{lectureId\}\.place`/)
    assert.match(readSource('app/dev/reading/Gallery.tsx'), /useReadingPosition\(\{ scrollRef, contentRef, storageKey: null, saved: null, ready: true \}\)/)
  })

  test("a lesson's own fonts are asked for while the lecture is fetched", () => {
    const fonts = readSource('app/components/learn/fonts.ts')
    for (const face of ['KaTeX_Main', 'KaTeX_Math', 'KaTeX_Size1', 'KaTeX_Size4', 'KaTeX_AMS', '"Inter Variable"']) assert.ok(fonts.includes(face), face)
    assert.match(readSource('app/components/learn/LectureWorkspace.tsx'), /useEffect\(warmLessonFonts, \[\]\)/)
    // Outside a browser it does nothing, and never fails.
    return import('../../app/components/learn/fonts').then(({ warmLessonFonts }) => assert.doesNotThrow(() => warmLessonFonts()))
  })
})
