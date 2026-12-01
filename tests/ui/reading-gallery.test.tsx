import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { SectionBody } from '../../app/components/learn/LessonDocument'
import { LESSONS } from '../../app/dev/reading/lessons'

// The reading gallery restyles what the lesson's own components draw, so its three styles depend on a few marks in
// that markup. If one of them goes, a style would quietly stop applying; these say which marks they are.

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

describe('what the reading styles hold on to in a lesson', () => {
  test('a box says what kind it is, and whether it has a title of its own', () => {
    const html = renderToStaticMarkup(
      <SectionBody
        sectionId="s1"
        text={[':::definition Median', 'The middle value.', ':::', '', ':::note', 'Not the mean.', ':::', '', ':::example Lyceo example: five numbers', 'Sort them.', ':::takeaways', '- Sort first.', ':::', ':::'].join('\n')}
      />,
    )
    assert.equal(count(html, /<section data-box="definition" data-box-titled=""/g), 1)
    assert.equal(count(html, /<section data-box="note" class=/g), 1, 'a box without a title carries no "titled" mark')
    assert.equal(count(html, /<section data-box="example" data-box-titled=""/g), 1)
    // The title is what the page shows; the kind is only a mark for styles.
    assert.ok(html.includes('>Median<') && html.includes('>Watch out<') && html.includes('>five numbers<') && html.includes('>Lyceo example<'))
    assert.equal(count(html, /<aside /g), 1, "an example's takeaways are its aside")
  })

  test('every kind of box of the gallery lessons is marked', () => {
    const html = LESSONS.map((l) => page(l.id)).join('')
    for (const kind of ['definition', 'theorem', 'example', 'note', 'takeaways', 'practice']) assert.ok(html.includes(`data-box="${kind}"`), kind)
    assert.equal(count(html, /<section data-box="practice" class=/g), 3, 'the three questions to try have no title of their own')
  })

  test('text, formulas, code, tables and subheadings keep the marks the styles use', () => {
    const html = page('computing') + page('probability')
    assert.ok(count(html, /class="lesson-text /g) > 20, 'paragraphs and lists')
    assert.ok(count(html, /class="lesson-math /g) >= 5, 'displayed formulas')
    assert.ok(count(html, /<h3 data-block="[^"]+"/g) >= 4, 'subheadings')
    assert.equal(count(html, /<pre data-block=/g), 1, 'code')
    assert.ok(count(html, /<table /g) >= 3, 'tables')
    assert.ok(count(html, /<div data-block="[^"]+"[^>]*class="max-w-full overflow-x-auto"><table/g) >= 3, 'a wide table scrolls in its own place')
  })
})

describe('what the reading styles hold on to in Ask Lyceo', () => {
  let html = ''
  before(async () => {
    // The panel's module makes the browser's client as it loads. Nothing here ever uses it: a stand-in address and
    // key are enough for the panel to be drawn.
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
    assert.equal(count(html, /<span class="[^"]*\bw-9\b[^"]*"/g), answers, "the laurel beside each of Lyceo's answers")
    assert.equal(count(html, /<span class="[^"]*\bsize-9\b[^"]*"/g), answers, "the mark beside each of the student's questions")
    assert.equal(count(html, /<div class="[^"]*\bbg-sage\b[^"]*"/g), answers, "the student's bubble")
    assert.equal(count(html, /<div class="[^"]*rounded-\[14px\] border [^"]*"/g), answers, "the surface of Lyceo's answer")
    assert.equal(count(html, /<div class="[^"]*\bfont-display\b[^"]*">/g), answers, "the text of Lyceo's answer")
    assert.ok(html.includes('<pre') && html.includes('def insert(root, key):'), 'code in an answer')
  })
})
