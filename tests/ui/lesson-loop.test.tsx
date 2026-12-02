import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { EARLIER } from '../../app/dev/reading/earlier'
import type { LectureView } from '../../app/lib/views'

// The learning loop on the page (LYCEO_LOOP): the lesson is one unit at a time. Its header says where the unit sits
// and how long the unit is, and the end of a unit offers its Quick Check, when the page can start one, and going on
// without it. Without the loop, the page is the one it was.

const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
const L = EARLIER.find((l) => l.id === 'earlier-first')!
const [first, second, last] = L.sections

describe('a lesson taught one unit at a time', () => {
  let LessonView: typeof import('../../app/components/learn/LessonView').LessonView
  let UnitEnd: typeof import('../../app/components/learn/LessonView').UnitEnd
  let LessonProgress: typeof import('../../app/components/learn/LessonParts').LessonProgress
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    ;({ LessonView, UnitEnd } = await import('../../app/components/learn/LessonView'))
    ;({ LessonProgress } = await import('../../app/components/learn/LessonParts'))
  })

  /** A lecture whose first unit is written and being read; its units take 4, 6 and 3 minutes. */
  const lecture = (loop: LectureView['loop'], over: Partial<NonNullable<LectureView['lesson']>> = {}): LectureView => ({
    depth: 'medium',
    lecture: { id: 7, title: L.title, role: 'lecture', status: 'mapped', policy: 'study', failure: null, pageCount: 12, courseId: 1, courseName: 'Probability', lectureDate: null },
    number: L.number,
    total: L.total,
    prevId: 6,
    nextId: 8,
    lesson: {
      id: 70,
      outline: L.sections.map((s, i) => ({ id: s.id, title: s.title, goal: '', kind: 'foundations', skillIds: [i + 1], pages: [1], minutes: [4, 6, 3][i] })),
      sections: { [first.id]: first.text },
      currentSection: first.id,
      completed: [],
      position: null,
      ...over,
    },
    messages: [],
    skills: [{ id: 1, name: 'A skill', state: 'new', label: 'New', reason: '' }],
    ...(loop ? { loop } : {}),
  })
  const page = (view: LectureView, onCheck: ((id: string) => Promise<void>) | undefined = async () => {}) =>
    renderToStaticMarkup(
      <LessonView view={view} setView={() => {}} scrollRef={{ current: null }} onAsk={() => {}} onPractice={async () => {}} onCheck={onCheck} onProgress={() => {}} onDeleted={() => {}} />,
    )
  const ALL = { checkable: L.sections.map((s) => s.id), checks: {} }

  test('the header is about the unit: where it sits, how long it is, and what comes next', () => {
    const html = page(lecture(ALL))
    assert.ok(html.includes('Unit 1 of 3'))
    assert.ok(html.includes('About 4 min') && html.includes('<span class="sr-only"> for this unit</span>'))
    assert.ok(html.includes(`Next: ${second.title}`))
    assert.match(html, /aria-valuetext="0 of 3 units studied"/)
    // The lecture's whole length is no longer what the header counts down.
    assert.ok(!html.includes('left in this lecture') && !/>13 min</.test(html))
    // The last unit says so.
    const end = page(lecture(ALL, { sections: Object.fromEntries(L.sections.map((s) => [s.id, s.text])), currentSection: last.id, completed: [first.id, second.id] }))
    assert.ok(end.includes('Unit 3 of 3') && end.includes('About 3 min') && end.includes('This is the last unit of the lecture.'))
  })

  test('a unit ends with its Quick Check first, and going on without it second', () => {
    const html = page(lecture(ALL))
    assert.ok(html.includes('Quick Check · 2–3 questions'))
    assert.ok(html.includes('Continue without checking'))
    assert.ok(html.includes('About 2 minutes, on what this unit taught. Skipping it doesn’t count for or against you.'))
    assert.ok(html.indexOf('Quick Check · 2–3 questions') < html.indexOf('Continue without checking'))
    // The Quick Check of the whole lecture's skills is not offered beside it.
    assert.ok(!html.includes('Practice this section'))
    // Only the unit being read is drawn: nothing of the next one is on the page, or asked for by drawing it.
    assert.equal(count(html, /<section aria-labelledby="s\d-title"/g), 1)
  })

  test('one already started is gone back to; one that is done is said to be, and going on is what is offered', () => {
    const started = page(lecture({ ...ALL, checks: { [first.id]: { status: 'active', sessionId: 41 } } }))
    assert.ok(started.includes('Continue your Quick Check') && started.includes('Continue without checking') && !started.includes('Quick Check · 2–3 questions'))
    const done = page(lecture({ ...ALL, checks: { [first.id]: { status: 'done', sessionId: 41 } } }))
    assert.ok(done.includes('You’ve done this unit’s Quick Check.') && done.includes(`Continue: ${second.title}`))
    assert.ok(!done.includes('Quick Check · 2–3 questions') && !done.includes('Continue without checking') && !done.includes('Skipping it'))
  })

  test('a unit that teaches nothing checkable has no Quick Check at all', () => {
    const html = page(lecture({ checkable: [second.id], checks: {} }))
    assert.ok(html.includes(`Continue: ${second.title}`))
    assert.ok(!/Quick Check|without checking|Skipping it/.test(html))
  })

  test('the last unit can be finished without its check', () => {
    const view = lecture(ALL, { sections: Object.fromEntries(L.sections.map((s) => [s.id, s.text])), currentSection: last.id, completed: [first.id, second.id] })
    const html = page(view)
    assert.ok(html.includes('Quick Check · 2–3 questions') && html.includes('Finish without checking'))
    assert.ok(page({ ...view, loop: { checkable: [], checks: {} } }).includes('Finish the lecture'))
  })

  test('what stands at the end of a unit, state by state', () => {
    const end = (p: Partial<Parameters<typeof UnitEnd>[0]>) =>
      renderToStaticMarkup(<UnitEnd check={null} checking={false} problem={null} onCheck={() => {}} next="The next unit" read={false} lessonComplete={false} onGoOn={() => {}} nextLecture={null} {...p} />)
    // Its questions are being written: the button says so and cannot be pressed twice.
    assert.match(end({ checking: true }), /<button type="button" disabled="" class="[^"]*"><span class="spinner" aria-hidden="true"><\/span> Writing your questions<\/button>/)
    // It could not be started: the reason is said, and going on is still there.
    const failed = end({ problem: 'Lyceo couldn’t write good questions this time. Try again.' })
    assert.ok(failed.includes('<p role="alert"') && failed.includes('Try again.') && failed.includes('Continue without checking') && failed.includes('Quick Check · 2–3 questions'))
    // No way to start one (the page was given none): going on is the one thing offered.
    assert.ok(!end({ onCheck: undefined }).includes('Quick Check') && end({ onCheck: undefined }).includes('Continue: The next unit'))
    // After the last unit: on to the next lecture, or the lecture is read.
    assert.ok(end({ next: null, lessonComplete: true, read: true, check: { status: 'done' }, nextLecture: '/courses/1/lectures/8' }).includes('href="/courses/1/lectures/8"'))
    assert.ok(end({ next: null, lessonComplete: true, read: true, check: undefined }).includes('You’ve read the whole lecture.'))
    assert.ok(end({ next: null, lessonComplete: false, check: undefined }).includes('A section above didn’t come out right.'))
  })

  test('without the loop the page is the one it was: the lecture’s minutes, sections, and the practice it offered', () => {
    const html = page(lecture(undefined))
    assert.match(html, /aria-valuetext="0 of 3 sections read"/)
    assert.ok(html.includes(' left in this lecture') && html.includes('13 min'))
    assert.ok(html.includes(`Continue: ${second.title}`) && html.includes('Practice this section'))
    assert.ok(!/Unit 1 of 3|Quick Check ·|without checking|Next: /.test(html))
    // The header's own part, given no unit, draws exactly what it drew.
    const plain = renderToStaticMarkup(<LessonProgress done={2} total={5} minutesLeft={9} depth="medium" onDepth={() => {}} />)
    assert.equal(renderToStaticMarkup(<LessonProgress done={2} total={5} minutesLeft={9} depth="medium" onDepth={() => {}} unit={null} />), plain)
    assert.match(plain, /aria-valuetext="2 of 5 sections read"/)
  })
})
