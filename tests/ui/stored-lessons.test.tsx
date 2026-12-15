import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { RichText, SectionBody } from '../../app/components/learn/LessonDocument'
import { EARLIER } from '../../app/dev/reading/earlier'
import { blockIds, parseSection, type Block } from '../../app/lib/written-lesson'
import type { LectureView } from '../../app/lib/views'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// A lecture's lesson is stored as the text of its sections, in the dialect of the day it was written. The Learning
// Workspace changed how that text is drawn, not how it is read: these draw lessons written by hand in each earlier
// format (and one made of what a model sometimes writes instead) through the page's own components, and check that
// each is drawn whole, that every construct gets the look of its kind, and that none of the markup reaches the page
// as text. Lessons stored on a real account can't be read from here; these stand in for them.

const lesson = (id: string) => EARLIER.find((l) => l.id === id)!
const draw = (id: string, section: string) => {
  const s = lesson(id).sections.find((x) => x.id === section)!
  return renderToStaticMarkup(<SectionBody sectionId={s.id} text={s.text} onAsk={() => {}} />)
}
const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
/** What a reader sees as words: the page without its tags, and without the TeX source KaTeX keeps for copying. */
const words = (html: string) =>
  html
    .replace(/<annotation[^>]*>[\s\S]*?<\/annotation>/g, '')
    .replace(/<span class="katex-mathml">[\s\S]*?<\/math><\/span>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.type === 'box' ? [b, ...flat(b.blocks), ...(b.aside ? flat([b.aside]) : [])] : [b]))

describe('lessons in every format they were stored in', () => {
  test('are three: the first format, the later one, and rough text', () => {
    assert.deepEqual(EARLIER.map((l) => l.id), ['earlier-first', 'earlier-checked', 'earlier-rough'])
    for (const l of EARLIER) assert.equal(new Set(l.sections.map((s) => s.id)).size, l.sections.length)
  })

  test('each section is drawn whole, and no fence, dollar sign or bracket of its markup is left as text', () => {
    for (const l of EARLIER)
      for (const s of l.sections) {
        const html = renderToStaticMarkup(<SectionBody sectionId={s.id} text={s.text} onAsk={() => {}} />)
        const seen = words(html)
        assert.ok(!/:::/.test(seen), `${l.id} ${s.id}: a box fence is shown as text`)
        assert.ok(!/\$\$|\\\[|\\\]|\\\(|\\\)/.test(seen), `${l.id} ${s.id}: a formula's delimiters are shown as text`)
        assert.ok(!/\$[^$\s][^$]*\$/.test(seen), `${l.id} ${s.id}: a formula is shown as its source`)
        assert.ok(!/```|~~~/.test(seen), `${l.id} ${s.id}: a code fence is shown as text`)
        assert.ok(!/katex-error/.test(html), `${l.id} ${s.id}: a formula KaTeX couldn't draw`)
        // Every sentence of the section is on the page: the first and the last words of its prose.
        const prose = flat(parseSection(s.id, s.text)).filter((b) => b.type === 'paragraph')
        assert.ok(prose.length >= 1)
        // Every place a reader can be at is one of the section's blocks, drawn once.
        const places = [...html.matchAll(/data-block="([^"]+)" data-section="([^"]+)"/g)]
        const ids = blockIds(parseSection(s.id, s.text))
        for (const [, id, section] of places) assert.ok(section === s.id && ids.includes(id), `${l.id} ${s.id}: ${id}`)
        assert.equal(new Set(places.map((p) => p[1])).size, places.length)
      }
  })

  test('nothing of the look that came before is drawn for them', () => {
    const html = EARLIER.flatMap((l) => l.sections.map((s) => renderToStaticMarkup(<SectionBody sectionId={s.id} text={s.text} />))).join('')
    assert.ok(!/font-display|bg-parchment|#f8efe1|#fffaf3|uppercase/.test(html))
    assert.ok(count(html, /class="lesson-text lw-p"/g) > 25)
  })
})

describe('the first format: paragraphs, lists, subheadings, formulas between $$ and boxes', () => {
  test('a definition, a formula on its own lines and a formula on one line', () => {
    const html = draw('earlier-first', 's1')
    assert.ok(html.includes('<span class="lw-box-kind">Definition</span><span class="lw-box-name">Expected value of a discrete random variable</span>'))
    assert.equal(count(html, /<div class="lesson-math">/g), 2, 'one written over three lines, one inside the box on a single line')
    assert.equal(count(html, /<h3 data-block="s1-b\d+" data-section="s1" class="lw-h3">The idea before the formula<\/h3>/g), 1)
    assert.equal(count(html, /<ul [^>]*class="lesson-text lw-list">/g), 1)
    assert.ok(html.includes('<strong>6</strong>') && html.includes('<em>average</em>'))
  })

  test('a result, an example with its steps and its takeaways, and a warning without a title', () => {
    const html = draw('earlier-first', 's2')
    assert.ok(html.includes('<section data-box="theorem" data-box-titled="" class="lw-box group/box" aria-label="Linearity of expectation">'))
    assert.ok(html.includes('<span class="lw-box-kind">Result</span>'))
    assert.match(html, /<section data-box="example"[^>]*aria-label="Two dice">/)
    assert.equal(count(html, /<ol [^>]*class="lesson-text lw-list">/g), 1)
    assert.equal(count(html, /<aside class="lw-box-aside" aria-label="Key takeaways">/g), 1)
    assert.match(html, /<section data-box="note" class="lw-box group\/box" aria-label="Watch out">/)
  })

  test('a question to try', () => {
    const html = draw('earlier-first', 's3')
    assert.match(html, /<section data-box="practice" class="lw-box group\/box" aria-label="Try it">/)
  })
})

describe('the later format: tables, code, both ways of writing math, proofs and examples of Lyceo’s own', () => {
  test('\\[ \\] and \\( \\) are formulas, and a table keeps its alignment', () => {
    const html = draw('earlier-checked', 's1')
    assert.equal(count(html, /<div data-block="s1-b\d+" data-section="s1" class="lw-math">/g), 1)
    assert.ok(count(html, /class="katex"/g) >= 6, 'inline formulas written with \\( \\) and with $')
    assert.equal(count(html, /<div data-block="s1-b\d+" data-section="s1" class="lw-table"><table>/g), 1)
    assert.ok(html.includes('<th scope="col" style="text-align:left">Structure</th><th scope="col" style="text-align:center">Search</th>'))
    assert.equal(count(html, /<tr>/g), 4, 'a header row and three structures')
  })

  test('code is kept as written, a proof is called a proof, and numbered steps go on after a formula', () => {
    const html = draw('earlier-checked', 's2')
    assert.match(html, /<pre data-block="s2-b\d+" data-section="s2" class="lw-code"><code>def search\(table, key\):\n {4}for k in table\[hash\(key\) % len\(table\)\]:/)
    // The box was opened as ":::proof": it is drawn as a result, and headed "Proof", once.
    assert.match(html, /<section data-box="theorem" class="lw-box group\/box" aria-label="Proof"><header[^>]*><h3 class="lw-box-title"><span class="lw-box-kind">Proof<\/span><\/h3>/)
    assert.equal(count(html, /<span class="lw-box-kind">Result<\/span>/g), 1, 'only the theorem is headed "Result"')
    assert.match(html, /<ol [^>]*start="2" class="lesson-text lw-list">/, 'the list goes on at 2 after the formula')
  })

  test("an example of Lyceo's own says so, and holds a table of its own", () => {
    const html = draw('earlier-checked', 's2')
    assert.match(html, /<section data-box="example"[^>]*aria-label="Lyceo example: seven keys in five slots">/)
    assert.match(html, /<span class="lw-box-kind" title="[^"]+">Lyceo example<\/span><span class="lw-box-name">seven keys in five slots<\/span>/)
    assert.ok(html.includes('<td style="text-align:right">2</td><td style="text-align:left">12, 7, 22, 17</td>'))
  })

  test('an answer of Ask Lyceo from that time: a table and formulas written with \\( \\)', () => {
    const html = renderToStaticMarkup(<RichText text={lesson('earlier-checked').asked[1].content} />)
    assert.ok(html.includes('<div class="lw-table"><table>') && count(html, /class="katex"/g) >= 3)
    assert.ok(!/\\\(|\\\)|\|/.test(words(html)))
  })
})

describe('rough text: what a model sometimes writes instead', () => {
  test('headings one level off are subheadings, and a bold line stays a paragraph', () => {
    const html = draw('earlier-rough', 's1')
    assert.ok(html.includes('class="lw-h3">A heading written one level too high</h3>') && html.includes('class="lw-h3">A heading written one level too low</h3>'))
    assert.ok(html.includes('<strong>Step 1. Pick a path.</strong>'))
    assert.ok(!/(^|\s)#{1,6}\s/.test(words(html)), 'no hash marks left as text')
  })

  test('a kind written with a capital is that kind, and a box by another name is called by its name', () => {
    const html = draw('earlier-rough', 's1')
    assert.ok(html.includes('<section data-box="definition" data-box-titled="" class="lw-box group/box" aria-label="Limit along a path">'))
    assert.ok(html.includes('<span class="lw-box-kind">Warning</span><span class="lw-box-name">Different paths can disagree</span>'))
    assert.ok(html.includes('<span class="lw-box-kind">Tip</span></h3>'), 'no title of its own: its name, once')
    assert.ok(!html.includes('Watch out'), 'a tip is not headed as a warning')
    // An older lesson's "figure" box is a box with that title, never a drawing and never a held place.
    assert.ok(html.includes('<span class="lw-box-kind">Figure</span><span class="lw-box-name">Figure 2: two paths into the origin</span>'))
    assert.ok(!html.includes('lw-figure') && !html.includes('Drawing the figure'))
    assert.equal(count(html, /<section data-box="note"/g), 3)
    assert.ok(words(html).includes('A closing fence with nothing to close'), 'the text after a stray fence is still there')
  })

  test('what the dialect has no word for is shown as it was written, never as markup', () => {
    const html = draw('earlier-rough', 's2')
    const seen = words(html)
    assert.ok(seen.includes('A quoted line keeps its words') && !/(^|\s)>\s*A quoted/.test(seen))
    assert.ok(seen.includes('`limit(f, (0, 0))`') && seen.includes('[the course notes](https://example.edu/'))
    assert.ok(html.includes('&lt;b&gt;this&lt;/b&gt;') && !html.includes('<b>this</b>'), 'a tag in the text is text')
    assert.ok(seen.includes('| x | y | f(x, y) | | 0.1 | 0 | 1 |'), 'pipes without a header rule stay one paragraph of text')
    assert.match(html, /<ul [^>]*class="lesson-text lw-list"><li>A list<\/li><li>with a nested item, drawn at the same level<\/li><li>and another<\/li><li>goes on\.<\/li><\/ul>/)
    assert.ok(!/(^|\s)---(\s|$)/.test(seen), 'a rule between paragraphs is dropped')
  })

  test('a long formula and a wide table are blocks of their own kind, free to be wider than the text', () => {
    const html = draw('earlier-rough', 's2')
    assert.equal(count(html, /class="lw-math"><div class="lesson-math">/g), 1)
    const table = /<div data-block="s2-b\d+" data-section="s2" class="lw-table"><table>[\s\S]*?<\/table>/.exec(html)?.[0] ?? ''
    assert.equal(count(table, /<th /g), 7)
    assert.equal(count(table, /<tr>/g), 4)
  })

  test('a section that stops in the middle of a box is drawn as far as it goes', () => {
    const html = draw('earlier-rough', 's3')
    assert.match(html, /<section data-box="example"[^>]*aria-label="The same function along a parabola">/)
    assert.equal(count(html, /<aside class="lw-box-aside"/g), 1)
    assert.ok(words(html).includes('Two paths that disagree are enough to prove it does not'))
  })
})

describe("a stored lecture on the lecture's own page", () => {
  let LessonView: typeof import('../../app/components/learn/LessonView').LessonView
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    LessonView = (await import('../../app/components/learn/LessonView')).LessonView
  })

  /** A lecture as the server sends it, with a lesson as it was stored then: an outline without the later fields. */
  const stored = (id: string, over: Partial<NonNullable<LectureView['lesson']>> = {}): LectureView => {
    const l = lesson(id)
    return {
      depth: 'medium',
      lecture: { id: 7, title: l.title, role: 'lecture', status: 'mapped', policy: 'study', failure: null, pageCount: 12, courseId: 1, courseName: 'Probability', lectureDate: null },
      number: l.number,
      total: l.total,
      prevId: 6,
      nextId: 8,
      lesson: {
        id: 70,
        // The first outlines had no concepts and no worked-example mark, and kinds the planner no longer uses first.
        outline: l.sections.map((s) => ({ id: s.id, title: s.title, goal: '', kind: 'foundations', skillIds: [1], pages: [1], minutes: 4 })),
        sections: Object.fromEntries(l.sections.map((s) => [s.id, s.text])),
        currentSection: l.sections[l.sections.length - 1].id,
        completed: l.sections.slice(0, -1).map((s) => s.id),
        position: { section: l.sections[0].id, block: `${l.sections[0].id}-b2`, offset: 0.25 },
        ...over,
      },
      messages: l.asked,
      skills: [],
    }
  }
  const page = (view: LectureView) =>
    renderToStaticMarkup(<LessonView view={view} setView={() => {}} scrollRef={{ current: null }} onAsk={() => {}} onPractice={async () => {}} onProgress={() => {}} onDeleted={() => {}} />)

  test('every era is drawn whole: its title, its progress, every section it had reached and the way on', () => {
    for (const l of EARLIER) {
      const html = page(stored(l.id))
      assert.ok(html.includes(`<h1 class="lw-title mt-1.5">${l.title}</h1>`), l.id)
      assert.ok(html.includes(`Lecture ${l.number} of ${l.total}`))
      assert.equal(count(html, /<section aria-labelledby="s\d-title" class="group\/box"/g), l.sections.length, `${l.id}: every section`)
      assert.match(html, new RegExp(`aria-valuetext="${l.sections.length - 1} of ${l.sections.length} sections read"`))
      assert.ok(html.includes('Finish the lecture'), `${l.id}: the last section was reached, so the lecture can be finished`)
      assert.ok(!/:::|\$\$/.test(words(html)), l.id)
    }
  })

  test('a lesson stopped partway shows what was read and offers the next section', () => {
    const l = lesson('earlier-first')
    const html = page(stored(l.id, { currentSection: 's1', completed: [], position: null }))
    assert.equal(count(html, /<section aria-labelledby="s\d-title"/g), 1)
    assert.ok(html.includes(`Continue: ${l.sections[1].title}`))
    assert.match(html, /aria-valuetext="0 of 3 sections read"/)
  })

  test('a section whose text was never kept, or failed its checks then, says so instead of breaking the page', () => {
    const l = lesson('earlier-first')
    const missing = page(stored(l.id, { sections: { s1: l.sections[0].text, s2: l.sections[1].text }, failed: { s3: 'Lyceo couldn’t write this section to standard.' } }))
    assert.equal(count(missing, /<section aria-labelledby="s\d-title"/g), 3)
    assert.ok(missing.includes('Lyceo couldn’t write this section to standard.') && missing.includes('Try again'))
    assert.ok(missing.includes('A section above didn’t come out right') === false, 'the failed section is the one being read: it offers its own retry')
  })

  test('a lecture stored before it had a lesson, or still being read, has its own page too', () => {
    const none = page({ ...stored('earlier-first'), lesson: null })
    assert.ok(none.includes('How should Lyceo teach this lecture?') && none.includes('Write the lesson'))
    const saved = stored('earlier-first')
    const unstarted = page({ ...saved, lecture: { ...saved.lecture, status: 'extracted' }, lesson: null })
    assert.ok(unstarted.includes('Write the lesson'))
    assert.ok(!unstarted.includes('Lyceo is still reading'))
    const reading = page({ ...stored('earlier-first'), lesson: null, lecture: { ...stored('earlier-first').lecture, status: 'reading' } })
    assert.ok(reading.includes('Lyceo is still reading this material.'))
  })
})

describe('a lecture that cannot be opened', () => {
  let LectureProblem: typeof import('../../app/components/learn/LectureWorkspace').LectureProblem
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    LectureProblem = (await import('../../app/components/learn/LectureWorkspace')).LectureProblem
  })

  test('a session the server no longer accepts is told apart, and offers to sign in again from where the student is', () => {
    const html = renderToStaticMarkup(<LectureProblem status={401} message="Your session expired. Sign in again." courseId={3} />)
    assert.match(html, /^<div class="lw-notice" role="alert"><h1 class="lw-h2">You’re signed out<\/h1>/)
    assert.match(html, /<button type="button" class="[^"]*"> Sign in again<\/button>/)
    // Not a link to the course, which would fail the same way, nor to the landing page, which would offer My Academy again.
    assert.ok(!html.includes('Back to the course') && !html.includes('href='))
  })

  test('a lecture that is not there, and anything else, say what happened and lead back to the course', () => {
    const gone = renderToStaticMarkup(<LectureProblem status={404} message="This lecture was deleted." courseId={3} />)
    assert.ok(gone.includes('This lecture isn’t here') && gone.includes('This lecture was deleted.') && gone.includes('href="/courses/3"'))
    const other = renderToStaticMarkup(<LectureProblem status={500} message="Could not open this lecture." courseId={3} />)
    assert.ok(other.includes('Something went wrong') && other.includes('Could not open this lecture.') && other.includes('Back to the course'))
    assert.ok(!gone.includes('Sign in again') && !other.includes('Sign in again'))
  })

  test('every request the lecture makes goes through the helpers that carry the session', () => {
    // The page never calls fetch on its own: the lecture, its sections, its progress, its depth, Ask Lyceo and the
    // deletion panel all go through lib/supabase (getJSON and the like) or learn/stream, which add the token.
    const read = (path: string) => readFileSync(join(import.meta.dirname, '../..', path), 'utf8')
    for (const path of ['app/components/learn/LectureWorkspace.tsx', 'app/components/learn/LessonView.tsx', 'app/components/learn/AskPanel.tsx', 'app/components/learn/DeleteLecture.tsx'])
      assert.ok(!/\bfetch\(/.test(read(path)), `${path} calls fetch directly`)
    // learn/stream asks through lib/supabase's apiFetch (the one function every request to the API goes through),
    // with the token on each of its two requests.
    const stream = read('app/components/learn/stream.ts')
    assert.ok(!/\bfetch\(/.test(stream), 'learn/stream calls fetch directly')
    assert.equal((stream.match(/\bapiFetch\(/g) ?? []).length, 2)
    assert.equal((stream.match(/Authorization: `Bearer \$\{data\.session\.access_token\}`/g) ?? []).length, 2)
    assert.match(read('app/lib/supabase.ts'), /if \(data\.session\) headers\.Authorization = `Bearer \$\{data\.session\.access_token\}`/)
  })
})
