import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHECK_IDLE, canExplain, checkReducer, checkScreen, checkTally, closesOnLeaving, onceAnswered, questionsLeft, tallyLine, type CheckEvent, type CheckState } from '../app/lib/unit-check'
import type { SessionView } from '../app/lib/views'
import { checkView, Q1, Q2, taught, type Given } from './helpers/check-session'

// A unit's Quick Check taken inside the lesson (the learning loop), as far as it is decided without a server or a
// browser: what it shows, one thing at a time, and what each thing the student does changes. The sessions are built
// with the server's own rule for what comes next.

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const run = (events: CheckEvent[], from: CheckState = CHECK_IDLE) => events.reduce(checkReducer, from)
const opened = (view: SessionView = checkView()) => run([{ type: 'start' }, { type: 'opened', view }])
/** The server's answer to a question, with the session as it then stands. */
const answered = (given: Given[], o: { clarify?: string | null; dontKnow?: boolean; uncertain?: boolean; feedback?: string | null; items?: Parameters<typeof checkView>[0] extends infer P ? (P extends { items?: infer I } ? I : never) : never } = {}): CheckEvent => {
  const last = given.at(-1)!
  return { type: 'answered', itemId: last.id, dontKnow: !!o.dontKnow, verdict: last.verdict, feedback: o.feedback ?? null, uncertain: !!o.uncertain, clarify: o.clarify ?? null, view: checkView({ given, items: o.items }) }
}
const kind = (s: CheckState) => checkScreen(s)?.kind ?? null

describe('one question at a time', () => {
  test('nothing is shown until the check is open, and a second start starts nothing', () => {
    assert.equal(checkScreen(CHECK_IDLE), null)
    const starting = run([{ type: 'start' }])
    assert.deepEqual([starting.phase, checkScreen(starting)], ['starting', null])
    assert.equal(run([{ type: 'start' }], starting), starting)
    const open = opened()
    assert.equal(run([{ type: 'start' }], open), open)
  })

  test('the first question, then its verdict, then the next question: never two at once', () => {
    let s = opened()
    let screen = checkScreen(s)
    assert.ok(screen?.kind === 'question')
    assert.deepEqual([screen.step.item.id, screen.label, screen.explanation, screen.clarify], ['q1', 'Question 1 of 2', null, null])

    s = run([{ type: 'draft', itemId: 'q1', text: 'B' }, { type: 'answering' }], s)
    assert.deepEqual([s.busy, s.drafts.q1], ['answer', 'B'])
    // While it is on its way a second answer is not sent.
    assert.equal(run([{ type: 'answering' }], s), s)

    s = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }])], s)
    screen = checkScreen(s)
    assert.ok(screen?.kind === 'feedback')
    assert.deepEqual([screen.step.item.id, screen.result.verdict, screen.last, screen.canExplain, s.busy], ['q1', 'correct', false, false, null])
    assert.equal(screen.answer?.solution, 'A larger $\\sigma$ spreads the same area over a wider range: lower and wider.')

    s = run([{ type: 'next' }], s)
    screen = checkScreen(s)
    assert.ok(screen?.kind === 'question')
    assert.deepEqual([screen.step.item.id, screen.label], ['q2', 'Question 2 of 2'])
    // What was typed for the first question is not in the second one's box.
    assert.equal(s.drafts.q2, undefined)
  })

  test('the last verdict says it is the last, with how the check went', () => {
    const s = run([answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }, { id: 'q2', answer: '1.5', verdict: 'correct' }])], opened())
    const screen = checkScreen(s)
    assert.ok(screen?.kind === 'feedback')
    assert.deepEqual([screen.last, screen.tally], [true, { questions: 2, answered: 2, right: 1 }])
    assert.equal(tallyLine(screen.tally), 'Quick Check done: 1 of 2 right.')
    assert.equal(questionsLeft(s), false)
  })

  test('an answer the server could not read as one answer keeps the question, with what it asks', () => {
    const s = run([{ type: 'draft', itemId: 'q2', text: 'about one and a half or two' }, { type: 'answering' }, answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: 'about one and a half or two', verdict: 'unclear', final: false }], { clarify: 'Which of the two is your answer?' })], opened(checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }] })))
    const screen = checkScreen(s)
    assert.ok(screen?.kind === 'question')
    assert.deepEqual([screen.step.item.id, screen.clarify, s.result, s.drafts.q2], ['q2', 'Which of the two is your answer?', null, 'about one and a half or two'])
  })

  test('a request that fails leaves the student where they were, with the reason', () => {
    assert.deepEqual([run([{ type: 'start' }, { type: 'failed', message: 'Lyceo couldn’t write good questions this time. Try again.' }]).phase], ['idle'])
    const s = run([{ type: 'answering' }, { type: 'answer-failed', message: 'Could not send your answer. Try again.' }], opened())
    assert.deepEqual([kind(s), s.busy, s.error], ['question', null, 'Could not send your answer. Try again.'])
    // Answered already somewhere else: the session is shown as it stands.
    const elsewhere = run([{ type: 'answering' }, { type: 'answer-failed', message: 'You already answered that question.', view: checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }] }) }], opened())
    const screen = checkScreen(elsewhere)
    assert.ok(screen?.kind === 'question' && screen.step.item.id === 'q2')
  })

  test('repeated inconclusive assessments preserve the draft and keep the question open without a solution', () => {
    let s = run([{ type: 'draft', itemId: 'q1', text: 'My reasoning is still here.' }], opened())
    const given: Given[] = []
    for (let attempt = 0; attempt < 3; attempt++) {
      given.push({ id: 'q1', answer: 'My reasoning is still here.', verdict: 'unclear', final: false, solution: null })
      s = run([{ type: 'answering' }, answered(given, {
        uncertain: true,
        clarify: 'I could not confirm this assessment reliably. Your progress is unchanged; try again.',
      })], s)
      const screen = checkScreen(s)
      assert.ok(screen?.kind === 'question')
      assert.equal(screen.step.item.id, 'q1')
      assert.ok(screen.step.answers.every((answer) => answer.solution === null && !answer.final))
      assert.equal(s.drafts.q1, 'My reasoning is still here.')
      assert.equal(s.result, null)
      assert.equal(onceAnswered(s.view!, 'q1'), null)
      assert.equal(closesOnLeaving(s), false)
      assert.equal(canExplain(s.view!, 'q1'), false)
    }
    s = run([answered([...given, { id: 'q1', answer: 'B', verdict: 'correct' }])], s)
    assert.equal(checkScreen(s)?.kind, 'feedback')
    assert.equal(s.view?.current, 'q2')
  })
})

describe('after a miss, nothing is written unless the student asks', () => {
  const missed = () => run([{ type: 'answering' }, answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }])], opened())

  test('the verdict comes with the worked solution the question already had, and the check is at rest', () => {
    const s = missed()
    const screen = checkScreen(s)
    assert.ok(screen?.kind === 'feedback')
    assert.deepEqual([screen.result.verdict, screen.canExplain, screen.last, s.busy], ['incorrect', true, false, null])
    assert.ok(screen.answer?.solution)
    // The server says an explanation could be written for it. Nothing here sends for one.
    assert.equal(s.view?.pendingTeach, 'q1')
  })

  test('no event but the student’s own request ever starts an explanation', () => {
    const view = checkView({ given: [{ id: 'q1', answer: 'A', verdict: 'incorrect' }] })
    const others: CheckEvent[] = [
      { type: 'start' }, { type: 'opened', view }, { type: 'failed', message: 'x' }, { type: 'draft', itemId: 'q1', text: 'A' }, { type: 'answering' },
      answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }]), { type: 'answer-failed', message: 'x' }, { type: 'next' }, { type: 'explained', view }, { type: 'explain-failed', message: 'x' },
      { type: 'finishing' }, { type: 'closed' }, { type: 'finish-failed', message: 'x' },
    ]
    for (const from of [CHECK_IDLE, opened(), missed()]) for (const e of others) assert.notEqual(checkReducer(from, e).busy, 'explain', e.type)
    assert.equal(checkReducer(missed(), { type: 'explaining' }).busy, 'explain')
  })

  test('the page asks for one only from the button the student presses', () => {
    const hook = read('app/components/learn/useUnitCheck.ts')
    // One place sends for an explanation, and it is the function the button calls.
    assert.equal(hook.match(/\/teach`/g)?.length, 1)
    assert.match(hook, /const explain = useCallback\(async \(\) => \{[\s\S]*?\/teach`/)
    assert.doesNotMatch(hook, /useEffect\([^)]*explain/)
    const card = read('app/components/learn/UnitCheck.tsx')
    assert.match(card, /<button type="button" onClick=\{onExplain\}/)
    assert.equal(card.match(/onExplain\b/g)?.length, 3)
    // Whereas the Quick Check's own page still explains by itself after a miss, as it always has.
    assert.match(read('app/sessions/[id]/page.tsx'), /if \(due && !skippedRef\.current\.includes\(due\)\) teach\(due\)/)
  })

  test('going on without it is always possible: the next question comes, and the miss stays a miss', () => {
    const s = run([{ type: 'next' }], missed())
    const screen = checkScreen(s)
    assert.ok(screen?.kind === 'question' && screen.step.item.id === 'q2' && screen.explanation === null)
    assert.deepEqual(checkTally(s.view), { questions: 2, answered: 1, right: 0 })
  })

  test('asked for, the explanation comes with a new problem, which is practice and not one of the check’s questions', () => {
    let s = run([{ type: 'explaining' }], missed())
    assert.equal(s.busy, 'explain')
    // Nothing else can be done while it is written: not a second request, not the next question.
    assert.equal(run([{ type: 'explaining' }], s), s)
    assert.equal(run([{ type: 'next' }], s), s)
    const withTeaching = [Q1, Q2, ...taught(Q1)]
    s = run([{ type: 'explained', view: checkView({ items: withTeaching, given: [{ id: 'q1', answer: 'A', verdict: 'incorrect' }] }) }], s)
    let screen = checkScreen(s)
    assert.ok(screen?.kind === 'question')
    assert.deepEqual([screen.step.item.id, screen.label, screen.explanation?.item.id, s.busy, s.result], ['p-q1', 'New problem', 'x-q1', null, null])

    s = run([{ type: 'answering' }, answered([{ id: 'q1', answer: 'A', verdict: 'incorrect' }, { id: 'p-q1', answer: '1.5', verdict: 'correct' }], { items: withTeaching })], s)
    screen = checkScreen(s)
    assert.ok(screen?.kind === 'feedback')
    assert.deepEqual([screen.label, screen.last, screen.canExplain], ['New problem', false, false])
    // The check's own tally is over its own questions: the new problem does not turn the miss into a right answer.
    assert.deepEqual(screen.tally, { questions: 2, answered: 1, right: 0 })
    s = run([{ type: 'next' }], s)
    screen = checkScreen(s)
    assert.ok(screen?.kind === 'question' && screen.step.item.id === 'q2' && screen.explanation === null)
  })

  test('a failed explanation leaves the verdict and the way on', () => {
    const s = run([{ type: 'explaining' }, { type: 'explain-failed', message: 'Lyceo couldn’t write the explanation this time.' }], missed())
    const screen = checkScreen(s)
    assert.ok(screen?.kind === 'feedback' && screen.canExplain)
    assert.deepEqual([s.busy, s.explainError], [null, 'Lyceo couldn’t write the explanation this time.'])
  })

  test('an explanation can be asked for after a miss only: not twice for one question, and at most twice per skill', () => {
    const view = (given: Given[], items = [Q1, Q2]) => checkView({ items, given })
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'correct' }]), 'q1'), false)
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'incorrect' }]), 'q1'), true)
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'partial' }]), 'q1'), true)
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'unclear', final: false }]), 'q1'), false)
    assert.equal(canExplain(view([]), 'q1'), false)
    // Already explained once.
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'incorrect' }], [Q1, Q2, ...taught(Q1)]), 'q1'), false)
    // The new problem missed too: one more explanation, another way. After that, none.
    const twice = [Q1, Q2, ...taught(Q1), ...taught({ ...Q1, id: 'p-q1' }, 2)]
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'incorrect' }, { id: 'p-q1', verdict: 'incorrect' }], [Q1, Q2, ...taught(Q1)]), 'p-q1'), true)
    assert.equal(canExplain(view([{ id: 'q1', verdict: 'incorrect' }, { id: 'p-q1', verdict: 'incorrect' }, { id: 'p-p-q1', verdict: 'incorrect' }], twice), 'p-p-q1'), false)
    // A session that is over writes nothing more.
    assert.equal(canExplain(checkView({ given: [{ id: 'q1', verdict: 'incorrect' }], status: 'completed' }), 'q1'), false)
  })
})

describe('leaving it', () => {
  test('with questions left the student is skipping the rest; with none, there is nothing to skip', () => {
    assert.equal(questionsLeft(CHECK_IDLE), false)
    assert.equal(questionsLeft(opened()), true)
    const one = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }])], opened())
    assert.equal(questionsLeft(one), true)
    const both = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '1.5', verdict: 'correct' }])], opened())
    assert.equal(questionsLeft(both), false)
  })

  test('what was not answered is not counted: the tally says how many were, and never calls a skipped question wrong', () => {
    const one = checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }] })
    assert.deepEqual(checkTally(one), { questions: 2, answered: 1, right: 1 })
    assert.equal(tallyLine(checkTally(one)), 'Quick Check: 1 of 2 answered.')
    assert.equal(tallyLine(checkTally(checkView())), 'Quick Check: 0 of 2 answered.')
    assert.equal(tallyLine(checkTally(checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '1.5', verdict: 'correct' }] }))), 'Quick Check done: 2 of 2 right.')
  })

  test('closed, it shows how it went and nothing more', () => {
    const done = checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }] })
    const s = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }]), { type: 'finishing' }, { type: 'closed' }, { type: 'next' }], opened())
    assert.deepEqual([s.phase, kind(s)], ['closed', 'done'])
    // Opened again later (a reload): a finished check is shown as finished, not as a question.
    const again = opened({ ...done, session: { ...done.session, status: 'completed' }, current: null, pendingTeach: null })
    assert.deepEqual([again.phase, kind(again)], ['closed', 'done'])
  })

  test('picked up half way, it opens at the question that was next', () => {
    const s = opened(checkView({ given: [{ id: 'q1', answer: 'B', verdict: 'correct' }] }))
    const screen = checkScreen(s)
    assert.ok(screen?.kind === 'question' && screen.step.item.id === 'q2' && screen.label === 'Question 2 of 2')
  })

  test('once nothing is left to answer the session is closed, unless the last miss can still be explained', () => {
    const view = (given: Given[], items = [Q1, Q2]) => checkView({ items, given })
    // A question remains: nothing to do. An answer the server could not read as one leaves its question open.
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'correct' }]), 'q1'), null)
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'correct' }, { id: 'q2', verdict: 'unclear', final: false }]), 'q2'), null)
    // The last answer is right: nothing more can be asked of the session.
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'incorrect' }, { id: 'q2', verdict: 'correct' }]), 'q2'), 'close')
    // The last answer is a miss: only an open session can write its explanation, so it waits for the student.
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'correct' }, { id: 'q2', verdict: 'incorrect' }]), 'q2'), 'keep')
    // The new problem that followed an explanation, answered right: closed. Missed after the second one: closed too.
    const once = [Q1, Q2, ...taught(Q2)]
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'correct' }, { id: 'q2', verdict: 'incorrect' }, { id: 'p-q2', verdict: 'correct' }], once), 'p-q2'), 'close')
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'correct' }, { id: 'q2', verdict: 'incorrect' }, { id: 'p-q2', verdict: 'incorrect' }], once), 'p-q2'), 'keep')
    const twice = [...once, ...taught({ ...Q2, id: 'p-q2' }, 2)]
    assert.equal(onceAnswered(view([{ id: 'q1', verdict: 'correct' }, { id: 'q2', verdict: 'incorrect' }, { id: 'p-q2', verdict: 'incorrect' }, { id: 'p-p-q2', verdict: 'incorrect' }], twice), 'p-p-q2'), 'close')
    // Already over on the server: nothing to close.
    assert.equal(onceAnswered(checkView({ given: [{ id: 'q1', verdict: 'correct' }, { id: 'q2', verdict: 'correct' }], status: 'completed' }), 'q2'), null)
  })

  test('leaving the page closes a check with every question answered, and only that one', () => {
    assert.equal(closesOnLeaving(CHECK_IDLE), false)
    assert.equal(closesOnLeaving(opened()), false)
    assert.equal(closesOnLeaving(run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }])], opened())), false)
    const all = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }])], opened())
    assert.equal(closesOnLeaving(all), true)
    // Being closed already, or closed: not again.
    assert.equal(closesOnLeaving(run([{ type: 'finishing' }], all)), false)
    assert.equal(closesOnLeaving(run([{ type: 'finishing' }, { type: 'closed' }], all)), false)
  })

  test('a closed check offers no explanation: the session could not write one', () => {
    const all = run([answered([{ id: 'q1', answer: 'B', verdict: 'correct' }, { id: 'q2', answer: '2', verdict: 'incorrect' }])], opened())
    const offered = (s: CheckState) => {
      const screen = checkScreen(s)
      return screen?.kind === 'feedback' ? screen.canExplain : null
    }
    assert.equal(offered(all), true)
    // The student finishes the lecture on this verdict: it stays on screen, without a button that would do nothing.
    assert.equal(offered(run([{ type: 'finishing' }], all)), false)
    const closed = run([{ type: 'finishing' }, { type: 'closed' }], all)
    assert.deepEqual([closed.phase, kind(closed), offered(closed)], ['closed', 'feedback', false])
    assert.deepEqual(run([{ type: 'explaining' }], closed), closed)
  })

  test('the page sets the session aside when questions are left, closes it once when none are, and never waits for that', () => {
    const hook = read('app/components/learn/useUnitCheck.ts')
    // Going on: closed when nothing is left, set aside otherwise.
    assert.match(hook, /if \(!s\.view\.current\) return close\(s\.view\.session\.id, activeSeconds\(\)\)/)
    assert.match(hook, /\/finish`, \{ pause: true,/)
    // The last answer closes it, unless the miss can still be explained; leaving the page with every question
    // answered closes it too. One flag keeps the three from closing it twice.
    assert.match(hook, /const after = res\.clarify \? null : onceAnswered\(res\.view, itemId\)\s+if \(after === 'close'\) close\(/)
    assert.match(hook, /if \(closing\.current \|\| !s\.view \|\| !closesOnLeaving\(s\)\) return\s+closing\.current = true/)
    assert.match(hook, /const close = useCallback\(\(sessionId: number, seconds: number\) => \{\s+if \(closing\.current\) return\s+closing\.current = true/)
    assert.equal(hook.split('pause: false').length - 1, 2)
    // Every answer is noted while it is on its way: the lesson asks for its next unit only once it is kept.
    assert.match(hook, /await trackAnswer\(\s+postJSON<Answered>\(`\/api\/sessions\/\$\{view\.session\.id\}\/answer`/)
    const end = read('app/components/learn/UnitEnd.tsx')
    assert.match(end, /const goOn = \(\) => \{\s+check\.settle\(\)\s+p\.onGoOn\(\)\s+\}/)
  })
})

describe('the words of a verdict', () => {
  test('what a rule says when it matched or did not is what the card leaves out, the verdict having said it', () => {
    const grading = read('app/lib/server/grading.ts')
    const card = read('app/components/learn/UnitCheck.tsx')
    for (const said of ['That matches.', 'That isn’t it.']) {
      assert.ok(grading.includes(`'${said}'`), said)
      assert.ok(card.includes(`'${said}'`), said)
    }
  })
})
