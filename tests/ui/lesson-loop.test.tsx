import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { EARLIER } from '../../app/dev/reading/earlier'
import type { SessionSummary } from '../../app/lib/study'
import type { LectureView, SessionView } from '../../app/lib/views'

// The learning loop on the page (LYCEO_LOOP): the lesson is one unit at a time. Each unit says which one it is and
// how long it takes; the header tells reading, writing and knowledge apart, and follows where the student is
// reading; the end of a unit offers its Quick Check and going on without it, and a Quick Check that came from a
// lesson goes back to it. Without the loop, the page is the one it was.

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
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
  const lecture = (loop: LectureView['loop'], over: Partial<NonNullable<LectureView['lesson']>> = {}, skills: LectureView['skills'] = [{ id: 1, name: 'A skill', state: 'new', label: 'Not checked yet', reason: '' }]): LectureView => ({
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
    skills,
    ...(loop ? { loop } : {}),
  })
  const page = (view: LectureView, onCheck: ((id: string) => Promise<void>) | undefined = async () => {}) =>
    renderToStaticMarkup(
      <LessonView view={view} setView={() => {}} scrollRef={{ current: null }} onAsk={() => {}} onPractice={async () => {}} onCheck={onCheck} onProgress={() => {}} onDeleted={() => {}} />,
    )
  const ALL = { checkable: L.sections.map((s) => s.id), checks: {} }
  const WHOLE = Object.fromEntries(L.sections.map((s) => [s.id, s.text]))
  const header = (html: string) => html.slice(html.indexOf('<header'), html.indexOf('</header>'))

  test('each unit says which one it is and how long it takes, above its own title', () => {
    const html = page(lecture(ALL, { sections: WHOLE, currentSection: last.id, completed: [first.id, second.id] }))
    for (const [i, s] of L.sections.entries())
      assert.ok(html.includes(`<p class="lw-measure lw-kicker mb-1.5">Unit ${i + 1} of 3 · About ${[4, 6, 3][i]} min</p><div class="lw-measure flex items-baseline justify-between gap-3"><h2 id="${s.id}-title"`), s.id)
    // The line is not a place of its own on the page: the reading position still starts at the title.
    assert.equal(count(html, /lw-kicker mb-1\.5" data-block/g), 0)
  })

  test('the header follows where the student is reading, not how far the lesson has got', () => {
    // A lecture read to its end before, opened again at its first unit.
    const reread = lecture(ALL, { sections: WHOLE, currentSection: last.id, completed: L.sections.map((s) => s.id), position: { section: first.id, block: `${first.id}-title`, offset: 0 } })
    const top = header(page(reread))
    assert.ok(top.includes('Unit 1 of 3') && top.includes('About 4 min') && top.includes('<span class="sr-only"> for this unit</span>'))
    assert.ok(top.includes(`Next: ${second.title}`))
    assert.ok(!top.includes('Unit 3 of 3') && !top.includes('This is the last unit of the lecture.'))
    // Half way through it, the header is about the second unit; at its last, it says so.
    const middle = header(page({ ...reread, lesson: { ...reread.lesson!, position: { section: second.id, block: `${second.id}-title`, offset: 0 } } }))
    assert.ok(middle.includes('Unit 2 of 3') && middle.includes('About 6 min') && middle.includes(`Next: ${last.title}`))
    const end = header(page({ ...reread, lesson: { ...reread.lesson!, position: { section: last.id, block: `${last.id}-title`, offset: 0 } } }))
    assert.ok(end.includes('Unit 3 of 3') && end.includes('About 3 min') && end.includes('This is the last unit of the lecture.'))
    // The lecture's whole length is not what the header counts down.
    assert.ok(!top.includes('left in this lecture') && !/>13 min</.test(top))
  })

  test('the page takes the unit on screen from the reading position, and only under the loop', () => {
    const view = read('app/components/learn/LessonView.tsx')
    assert.match(view, /onSection: looping \? setReadingId : undefined,/)
    assert.match(view, /lessonProgress\(\{ outline, readingId, fallback: current, completed, written: finished, skills: view\.skills \}\)/)
    const hook = read('app/components/learn/useReadingPosition.ts')
    assert.match(hook, /if \(a\?\.section && a\.section !== reading\.current\) \{\s+reading\.current = a\.section\s+onSectionRef\.current\?\.\(a\.section\)/)
  })

  test('reading, writing and knowledge are three counts, each under its own name', () => {
    // A lesson just begun: nothing read yet, one unit written, nothing checked.
    const begun = header(page(lecture(ALL)))
    assert.match(begun, /aria-label="Units read" aria-valuemin="0" aria-valuemax="3" aria-valuenow="0" aria-valuetext="0 of 3 units read, 1 written"/)
    assert.ok(begun.includes('<dt>Read</dt><dd>0 of 3</dd>') && begun.includes('<dt>Written</dt><dd>1 of 3</dd>'))
    assert.match(begun, /<dt>Skills<\/dt><dd><span class="lw-three-state"><i aria-hidden="true" style="background:#[0-9a-f]{6}"><\/i>1 not checked yet<\/span><\/dd>/)
    // Two units read, three written (the old look-ahead wrote one more than was read), and skills in several states.
    const skills: LectureView['skills'] = [
      { id: 1, name: 'A', state: 'learning', label: 'Learning', reason: '' },
      { id: 2, name: 'B', state: 'confirmed', label: 'Confirmed', reason: '' },
      { id: 3, name: 'C', state: 'new', label: 'Not checked yet', reason: '' },
      { id: 4, name: 'D', state: 'learning', label: 'Learning', reason: '' },
      { id: 5, name: 'E', state: 'needs_practice', label: 'Needs practice', reason: '' },
    ]
    const further = header(page(lecture(ALL, { sections: WHOLE, currentSection: last.id, completed: [first.id, second.id] }, skills)))
    assert.match(further, /aria-valuenow="2" aria-valuetext="2 of 3 units read, 3 written"/)
    assert.match(further, /<span style="width:100%"><\/span><div style="width:66\.6\d+%"><\/div>/)
    assert.ok(further.includes('<dt>Read</dt><dd>2 of 3</dd>') && further.includes('<dt>Written</dt><dd>3 of 3</dd>'))
    assert.deepEqual([...further.matchAll(/<\/i>(\d [a-z ]+)<\/span>/g)].map((m) => m[1]), ['1 confirmed', '2 learning', '1 needs practice', '1 not checked yet'])
    // A lecture with no skill of its own says nothing about skills.
    assert.ok(!header(page(lecture(ALL, {}, []))).includes('<dt>Skills</dt>'))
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
    assert.match(html, /aria-label="Lesson progress" aria-valuemin="0" aria-valuemax="3" aria-valuenow="0" aria-valuetext="0 of 3 sections read"/)
    assert.ok(html.includes(' left in this lecture') && html.includes('13 min'))
    assert.ok(html.includes(`Continue: ${second.title}`) && html.includes('Practice this section'))
    assert.ok(!/Unit 1 of 3|Quick Check ·|without checking|Next: |lw-kicker mb-1\.5|lw-three|lw-progress-two|<dt>/.test(html))
    // The header's own part, given no progress of the loop, draws exactly what it drew.
    const plain = renderToStaticMarkup(<LessonProgress done={2} total={5} minutesLeft={9} depth="medium" onDepth={() => {}} />)
    assert.equal(renderToStaticMarkup(<LessonProgress done={2} total={5} minutesLeft={9} depth="medium" onDepth={() => {}} progress={null} />), plain)
    assert.match(plain, /<div class="lw-progress min-w-\[6rem\] flex-1" role="progressbar" aria-label="Lesson progress" aria-valuemin="0" aria-valuemax="5" aria-valuenow="2" aria-valuetext="2 of 5 sections read"><div style="width:40%"><\/div><\/div>/)
  })

  test('the page starts a unit’s Quick Check once, and takes the student to it with the way back', () => {
    const view = read('app/components/learn/LessonView.tsx')
    assert.match(view, /if \(!section \|\| !onCheck \|\| startingCheck\.current\) return\s+startingCheck\.current = true/)
    const workspace = read('app/components/learn/LectureWorkspace.tsx')
    assert.match(workspace, /const sessionId = await startUnitCheck\(\{ courseId: owner, materialId: lectureId, sectionId \}\)\s+router\.push\(checkAddress\(sessionId, `\/courses\/\$\{owner\}\/\$\{section\}\/\$\{lectureId\}`\)\)/)
    assert.match(workspace, /onCheck=\{check\}/)
    assert.match(read('app/components/study/client.ts'), /unit: \{ materialId: opts\.materialId, sectionId: opts\.sectionId \}/)
  })
})

describe('a Quick Check that came from a lesson', () => {
  let QuickCheckView: typeof import('../../app/components/study/QuickCheckView').QuickCheckView
  before(async () => {
    ;({ QuickCheckView } = await import('../../app/components/study/QuickCheckView'))
  })
  const summary: SessionSummary = {
    version: 1, courseName: 'Probability', minutes: 2, questions: 2, onYourOwn: ['A skill'], withHelp: [], corrected: [], partly: [], toPractice: [], uncertain: 0, overTime: [], tomorrow: null, remaining: 0, finished: true,
  }
  const view: SessionView = {
    session: { id: 41, status: 'completed', mode: 'quick_check', courseId: 1, courseName: 'Probability', activeSeconds: 120, startedAt: '2026-12-02T14:10:00Z' },
    steps: [], current: null, pendingTeach: null, questions: 2, answered: 2, remaining: 0, hints: [], hintsLeft: 0, skillNames: {}, materialTitles: {}, summary,
  }
  const closure = (lesson: string | null, paused = false) =>
    renderToStaticMarkup(
      <QuickCheckView
        view={view} answer="" setAnswer={() => {}} clarify={null} result={null} pending={null} teachError={null} busy={null} closure={{ summary, paused }} lesson={lesson} error={null}
        onSubmit={() => {}} onHint={() => {}} onContinue={() => {}} onRetryTeach={() => {}} onSkipTeach={() => {}} onFinish={() => {}} onResume={() => {}}
      />,
    )

  test('goes back to that lesson when it closes, where the student decides to go on', () => {
    const html = closure('/courses/1/lectures/7')
    assert.match(html, /<a class="btn btn-primary no-underline" href="\/courses\/1\/lectures\/7">Back to the lesson<\/a>/)
    assert.ok(!html.includes('Back to My Academy'))
    // Stopped for now: keeping going comes first, the lesson is still one step away.
    const paused = closure('/courses/1/lectures/7', true)
    assert.ok(paused.includes('Keep going'))
    assert.match(paused, /<a class="btn btn-quiet no-underline" href="\/courses\/1\/lectures\/7">Back to the lesson<\/a>/)
  })

  test('any other Quick Check closes as it always did', () => {
    const html = closure(null)
    assert.match(html, /<a class="btn btn-primary no-underline" href="\/dashboard">Back to My Academy<\/a>/)
    assert.ok(!html.includes('Back to the lesson'))
  })

  test('the page reads the way back from its own address, and only a lesson’s path is one', () => {
    const page = read('app/sessions/[id]/page.tsx')
    assert.match(page, /setLesson\(lessonReturnPath\(window\.location\.search\)\)/)
    assert.match(page, /lesson=\{lesson\}/)
    assert.doesNotMatch(page, /useSearchParams/)
  })
})
