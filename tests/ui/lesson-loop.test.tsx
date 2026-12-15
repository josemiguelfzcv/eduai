import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { EARLIER } from '../../app/dev/reading/earlier'
import { CHECK_IDLE, checkReducer, type CheckEvent, type CheckState } from '../../app/lib/unit-check'
import type { LectureView, SessionView } from '../../app/lib/views'
import { checkView, Q1, Q2, taught, type Given } from '../helpers/check-session'

// The learning loop on the page (LYCEO_LOOP). The lesson is one unit at a time: each unit says which one it is and
// how long it takes; the header tells reading, writing and knowledge apart, and follows where the student is
// reading; and a unit's Quick Check is taken where the unit ends, one question at a time, without leaving the
// lesson. Without the loop, the page is the one it was.
//
// These draw the page without a browser, so they show every state as it is drawn. That the page moves between the
// states as it should is in unit-check-flow.test.ts (the rule) and was run in a browser against a stand-in server.

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length
const L = EARLIER.find((l) => l.id === 'earlier-first')!
const [first, second, last] = L.sections
const WHOLE = Object.fromEntries(L.sections.map((s) => [s.id, s.text]))
const ALL = { checkable: L.sections.map((s) => s.id), checks: {} }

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

describe('a lesson taught one unit at a time', () => {
  let LessonView: typeof import('../../app/components/learn/LessonView').LessonView
  let LessonProgress: typeof import('../../app/components/learn/LessonParts').LessonProgress
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    ;({ LessonView } = await import('../../app/components/learn/LessonView'))
    ;({ LessonProgress } = await import('../../app/components/learn/LessonParts'))
  })
  const page = (view: LectureView) =>
    renderToStaticMarkup(<LessonView view={view} setView={() => {}} scrollRef={{ current: null }} onAsk={() => {}} onPractice={async () => {}} onChecked={() => {}} onProgress={() => {}} onDeleted={() => {}} />)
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

  test('the unit being read ends with its Quick Check first, and going on without it second', () => {
    const html = page(lecture(ALL))
    assert.ok(html.includes('Quick Check · 2–3 questions') && html.includes('Continue without checking'))
    assert.ok(html.includes('About 2 minutes, on what this unit taught. Skipping it doesn’t count for or against you.'))
    assert.ok(html.indexOf('Quick Check · 2–3 questions') < html.indexOf('Continue without checking'))
    // The Quick Check of the whole lecture's skills, on a page of its own, is not offered beside it.
    assert.ok(!html.includes('Practice this section'))
    // Only the unit being read is drawn: nothing of the next one is on the page, or asked for by drawing it.
    assert.equal(count(html, /<section aria-labelledby="s\d-title"/g), 1)
    // One already begun is gone back to; one that is done is said to be; a unit with nothing to check has none.
    const begun = page(lecture({ ...ALL, checks: { [first.id]: { status: 'active', sessionId: 41 } } }))
    assert.ok(begun.includes('Continue your Quick Check') && begun.includes('Continue without checking') && !begun.includes('Quick Check · 2–3 questions'))
    assert.ok(begun.includes('It opens where you left it. Skipping it doesn’t count for or against you.'))
    const done = page(lecture({ ...ALL, checks: { [first.id]: { status: 'done', sessionId: 41 } } }))
    assert.ok(done.includes('You’ve done this unit’s Quick Check.') && done.includes(`Continue: ${second.title}`))
    assert.ok(!done.includes('Quick Check · 2–3 questions') && !done.includes('Continue without checking') && !done.includes('Skipping it'))
    const none = page(lecture({ checkable: [second.id], checks: {} }))
    assert.ok(none.includes(`Continue: ${second.title}`) && !/Quick Check|without checking|Skipping it/.test(none.slice(none.indexOf('</header>'))))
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
})

describe('a unit’s Quick Check, taken inside the lesson', () => {
  let UnitEndView: typeof import('../../app/components/learn/UnitEnd').UnitEndView
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    ;({ UnitEndView } = await import('../../app/components/learn/UnitEnd'))
  })
  const run = (events: CheckEvent[], from: CheckState = CHECK_IDLE) => events.reduce(checkReducer, from)
  const opened = (view: SessionView = checkView()) => run([{ type: 'start' }, { type: 'opened', view }])
  const answered = (given: Given[], o: { feedback?: string | null; dontKnow?: boolean; uncertain?: boolean; clarify?: string | null; items?: Parameters<typeof checkView>[0] extends infer P ? (P extends { items?: infer I } ? I : never) : never } = {}): CheckEvent => ({
    type: 'answered', itemId: given.at(-1)!.id, dontKnow: !!o.dontKnow, verdict: given.at(-1)!.verdict, feedback: o.feedback ?? null, uncertain: !!o.uncertain, clarify: o.clarify ?? null, view: checkView({ given, items: o.items }),
  })
  const end = (state: CheckState, p: Partial<Parameters<typeof UnitEndView>[0]> = {}) =>
    renderToStaticMarkup(
      <UnitEndView check={null} next="The next unit" read={false} lessonComplete={false} nextLecture={null} state={state} onStart={() => {}} onDraft={() => {}} onSubmit={() => {}} onNext={() => {}} onExplain={() => {}} onGoOn={() => {}} {...p} />,
    )
  const PRIMARY = 'bg-grove px-6 py-3'

  test('before it is started: the offer, and going on without it', () => {
    const html = end(CHECK_IDLE)
    assert.ok(html.includes('Quick Check · 2–3 questions') && html.includes('Continue without checking') && !html.includes('lw-check'))
    // Its questions are being written: the button says so and cannot be pressed twice. Going on stays possible.
    const starting = end(run([{ type: 'start' }]))
    assert.match(starting, /<button type="button" disabled="" class="[^"]*"><span class="spinner" aria-hidden="true"><\/span> Writing your questions<\/button>/)
    assert.ok(starting.includes('Continue without checking'))
    assert.ok(end(run([{ type: 'start' }]), { check: { status: 'active' } }).includes('Opening your Quick Check'))
    // It could not be started: the reason is said, and both ways on are still there.
    const failed = end(run([{ type: 'start' }, { type: 'failed', message: 'Lyceo couldn’t write good questions this time. Try again.' }]))
    assert.ok(failed.includes('<p role="alert"') && failed.includes('Try again.') && failed.includes('Quick Check · 2–3 questions') && failed.includes('Continue without checking'))
    // Where the page cannot start one, going on is all there is.
    const plain = end(CHECK_IDLE, { onStart: undefined })
    assert.ok(!plain.includes('Quick Check') && plain.includes('Continue: The next unit'))
  })

  test('one question at a time, in a box of the lesson’s own kind, with the way on beside it', () => {
    const html = end(opened())
    assert.match(html, /<section tabindex="-1" class="lw-box lw-check" data-box="check" aria-label="Quick Check"><header class="lw-box-head"><h3 class="lw-box-title"><span class="lw-box-kind">Quick Check<\/span><span class="lw-box-name">Question 1 of 2<\/span><\/h3><\/header>/)
    // The first question and its four choices, and nothing of the second.
    assert.ok(html.includes('Two normal curves have the same mean.') && !html.includes('what is the'))
    assert.equal(count(html, /<input type="radio" name="check-q1"/g), 4)
    assert.equal(count(html, /class="lw-check-prompt"/g), 1)
    // Nothing chosen yet: there is nothing to check. Saying "I don't know yet" is always possible.
    assert.match(html, /<button type="submit" disabled="" class="[^"]*">Check my answer<\/button>/)
    assert.ok(html.includes('I don’t know yet'))
    assert.match(end(run([{ type: 'draft', itemId: 'q1', text: 'B' }], opened())), /<input type="radio" name="check-q1" checked="" value="B"\/>[\s\S]*<button type="submit" class="[^"]*">Check my answer<\/button>/)
    // Going on is offered throughout, and says what it leaves.
    assert.match(html, /<button type="button" class="[^"]*border-ws-rule[^"]*"> Skip the rest and continue<\/button>/)
    assert.ok(html.includes('What you don’t answer isn’t counted, for or against you.'))
    assert.ok(!html.includes('Quick Check · 2–3 questions') && !html.includes('About 2 minutes'))
    // On the last unit of the lecture, going on is finishing it.
    assert.ok(end(opened(), { next: null, lessonComplete: true }).includes('Skip the rest and finish'))
  })

  test('a number and a few words each get the field that fits', () => {
    const number = end(opened(checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }] })))
    assert.ok(number.includes('Question 2 of 2'))
    assert.match(number, /<input type="text" inputMode="decimal" autoComplete="off" maxLength="4000" aria-label="Your answer" placeholder="Your answer, as a number" class="lw-check-input lw-check-input-short" value=""\/>/)
    const words = end(opened(checkView({ items: [{ ...Q1, format: 'short_text', choices: undefined }, Q2] })))
    assert.match(words, /<textarea rows="3" maxLength="4000" aria-label="Your answer" placeholder="Your answer, in a sentence or two" class="lw-check-input"><\/textarea>/)
    // While an answer is on its way nothing can be sent twice.
    const sending = end(run([{ type: 'draft', itemId: 'q1', text: 'B' }, { type: 'answering' }], opened()))
    assert.match(sending, /<button type="submit" disabled="" class="[^"]*"><span class="spinner" aria-hidden="true"><\/span> Checking<\/button>/)
    assert.equal(count(sending, /<input type="radio" disabled="" name="check-q1"/g), 4)
  })

  test('a right answer: said at once, with the next question one press away', () => {
    const html = end(run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }], { feedback: 'That matches.' })], opened()))
    assert.match(html, /<p class="lw-verdict" data-verdict="correct"><strong>Right\.<\/strong><\/p>/)
    assert.match(html, /<li class="lw-choice" data-picked="right">/)
    // How to solve it is there, closed: they got it.
    assert.match(html, /<details class="lw-check-solution"><summary>How to solve it<\/summary>/)
    assert.match(html, /<button type="button" class="[^"]*bg-grove[^"]*">Next question<\/button>/)
    assert.ok(!html.includes('Explain it'))
  })

  test('a miss: the verdict and the worked solution at once; a longer explanation only if asked for', () => {
    const html = end(run([answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }], { feedback: 'That isn’t it.' })], opened()))
    assert.match(html, /<p class="lw-verdict" data-verdict="incorrect"><strong>Not quite\.<\/strong><\/p>/)
    assert.match(html, /<li class="lw-choice" data-picked="wrong"><span class="lw-choice-letter" aria-hidden="true">A<\/span><span class="lw-choice-text">[\s\S]*?<\/span><span class="lw-choice-yours">Your answer<\/span><\/li>/)
    assert.equal(count(html, /lw-choice-yours/g), 1)
    assert.match(html, /<details class="lw-check-solution" open=""><summary>How to solve it<\/summary><div class="lw-check-prompt"><p>A larger /)
    // Both ways on: the next question first, the explanation as a quieter thing to press.
    assert.match(html, /<button type="button" class="[^"]*bg-grove[^"]*">Next question<\/button><button type="button" class="lw-check-quiet">Explain it, with a new problem<\/button>/)
    assert.ok(!html.includes('lw-check-explain"') && !html.includes('Writing an explanation'))
    // What a grader wrote about the answer is shown; what only repeats the verdict is not.
    const said = end(run([answered([{ id: 'q1', answer: 'A', verdict: 'partial' }], { feedback: 'The width is right, the height is not.' })], opened()))
    assert.match(said, /<p class="lw-verdict" data-verdict="partial"><strong>Partly right\.<\/strong> The width is right, the height is not\.<\/p>/)
    // "I don't know yet" is answered with how it works, not with a verdict on the student.
    const unknown = end(run([answered([{ id: 'q1', answer: '', verdict: 'incorrect' }], { dontKnow: true, feedback: 'That’s fine. Here’s how it works.' })], opened()))
    assert.match(unknown, /<strong>Here’s how it works\.<\/strong><\/p><details class="lw-check-solution" open="">/)
    // An answer whose grading was uncertain counts neither way, and says so.
    const unsure = end(run([answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }], { uncertain: true })], opened()))
    assert.match(unsure, /data-verdict="unclear"><strong>Lyceo couldn’t tell\.<\/strong> The grading of this answer was uncertain, so it counts neither way\./)
  })

  test('the explanation the student asked for: a wait that says what is being written, then the idea and a new problem', () => {
    const missed = run([answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }])], opened())
    const waiting = end(run([{ type: 'explaining' }], missed))
    assert.ok(waiting.includes('Writing an explanation and a new problem. This takes about half a minute.'))
    assert.ok(!waiting.includes('Next question') && !waiting.includes('>Explain it'))
    const items = [Q1, Q2, ...taught(Q1)]
    const html = end(run([{ type: 'explaining' }, { type: 'explained', view: checkView({ items, given: [{ id: 'q1', answer: 'A', verdict: 'incorrect' }] }) }], missed))
    assert.ok(html.includes('<span class="lw-box-name">New problem</span>'))
    assert.match(html, /<div class="lw-check-explain"><p class="lw-check-explain-title">Here’s the idea<\/p><div class="lw-check-prompt"><p>The area under the curve is always 1/)
    assert.ok(html.includes('“the area under the density is always 1” </span>From The normal distribution, page 5.'))
    // The new problem comes under it, to answer like any other.
    assert.ok(html.indexOf('lw-check-explain') < html.indexOf('what is the') && html.includes('Check my answer'))
    // It failed: the reason, and both ways on again.
    const failed = end(run([{ type: 'explaining' }, { type: 'explain-failed', message: 'Lyceo couldn’t write the explanation this time.' }], missed))
    assert.ok(failed.includes('<p role="alert"') && failed.includes('Next question') && failed.includes('Explain it, with a new problem'))
  })

  test('the last verdict says how it went, and going on becomes the one thing to do', () => {
    const html = end(run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '1.5', verdict: 'correct' }])], opened()))
    assert.ok(html.includes('<p class="lw-check-given"><span>Your answer</span>'))
    assert.ok(html.includes('That was the last question. Quick Check done: 2 of 2 right.'))
    assert.ok(!html.includes('Next question') && !html.includes('Skip the rest') && !html.includes('isn’t counted'))
    assert.match(html, new RegExp(`<button type="button" class="[^"]*${PRIMARY}[^"]*"><svg[\\s\\S]*?</svg> Continue: The next unit</button>`))
    // Missed, the last one can still be explained before going on.
    const missed = end(run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }])], opened()))
    assert.ok(missed.includes('That was the last question. Quick Check done: 1 of 2 right.') && missed.includes('Explain it, with a new problem') && missed.includes('Continue: The next unit'))
    // Once the check is closed (the lecture was finished on this verdict), the verdict stays and the button is gone:
    // a closed session writes no explanation.
    const over = end(run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }]), { type: 'finishing' }, { type: 'closed' }], opened()), { next: null, lessonComplete: true, read: true })
    assert.ok(over.includes('That was the last question. Quick Check done: 1 of 2 right.') && over.includes('Not quite.') && !over.includes('Explain it'))
    assert.ok(over.includes('You’ve read the whole lecture.'))
  })

  test('closed, it is one line, and the lesson goes on', () => {
    const closed = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }]), { type: 'finishing' }, { type: 'closed' }, { type: 'next' }], opened())
    const html = end(closed)
    assert.match(html, /<section tabindex="-1" class="lw-box lw-check" data-box="check" aria-label="Quick Check"><p class="lw-check-done">Quick Check done: 1 of 2 right\.<\/p><\/section>/)
    assert.ok(html.includes('Continue: The next unit') && !html.includes('Check my answer'))
    // At the end of the lecture: on to the next one, or it is all read.
    assert.ok(end(closed, { next: null, lessonComplete: true, read: true, nextLecture: '/courses/1/lectures/8' }).includes('href="/courses/1/lectures/8"'))
    assert.ok(end(CHECK_IDLE, { check: undefined, next: null, lessonComplete: true, read: true }).includes('You’ve read the whole lecture.'))
    assert.ok(end(CHECK_IDLE, { check: undefined, next: null, lessonComplete: false }).includes('A section above didn’t come out right.'))
    assert.ok(end(CHECK_IDLE, { check: null, next: null, lessonComplete: true }).includes('Finish without checking'))
  })

  test('a question the server could not read an answer to asks again, with what was typed kept', () => {
    const given: Given[] = [{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: 'one and a half, or two', verdict: 'unclear', final: false }]
    const html = end(run([{ type: 'draft', itemId: 'q2', text: 'one and a half, or two' }, answered(given, { clarify: 'Which of the two is your answer?' })], opened(checkView({ given: given.slice(0, 1) }))))
    assert.ok(html.includes('<p class="lw-check-ask" role="status">Which of the two is your answer?</p>'))
    assert.ok(html.includes('value="one and a half, or two"') && html.includes('Check my answer'))
  })

  test('taking it never leaves the lesson: the page starts it in place and reads the lecture again when it closes', () => {
    const workspace = read('app/components/learn/LectureWorkspace.tsx')
    assert.doesNotMatch(workspace, /startUnitCheck|checkAddress/)
    assert.match(workspace, /onChecked=\{checked\}/)
    assert.match(workspace, /const checked = \(\) => \{\s+getJSON<LectureView>\(`\/api\/lectures\/\$\{lectureId\}\?\$\{clockQuery\(\)\}`\)\.then\(/)
    const hook = read('app/components/learn/useUnitCheck.ts')
    assert.doesNotMatch(hook, /router|useRouter|location/)
    assert.match(hook, /const sessionId = await startUnitCheck\(\{ courseId: o\.courseId, materialId: o\.materialId, sectionId: o\.sectionId \}\)/)
    // One start at a time, and each unit has its own check: going on to the next unit starts from nothing.
    assert.match(hook, /if \(working\.current \|\| now\.current\.phase !== 'idle'\) return/)
    assert.match(read('app/components/learn/LessonView.tsx'), /<UnitClose\s+\/\/ [^\n]+\n\s+key=\{section\.id\}/)
  })
})
