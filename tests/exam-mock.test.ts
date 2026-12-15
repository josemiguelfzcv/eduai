import assert from 'node:assert/strict'
import test from 'node:test'
import {
  initialPractice,
  examMetrics,
  nextQuestion,
  roundAttempts,
  topicProgress,
  practiceTarget,
  followingRound,
} from '../app/lib/exam-practice'
import { score } from '../app/lib/exam-mock'
import { studentView, type StoredPractice } from '../app/lib/server/exam-practice'
import { gradeNext, installMock, saveDraft } from '../app/lib/server/exam-mock'
function plan(): StoredPractice {
  const skills = ['Bias', 'Privacy'].map((topic) => ({
    topic,
    name: topic,
    context: 'private notes',
    source: 'L1',
    quote: 'private source',
  }))
  return {
    ...initialPractice('', { basis: 'lecture', profile: 'inferred', skills, sources: ['L1'] }),
    key: null,
    approved: true,
  }
}
const questions = [0, 1].map((skill) => ({
  skill,
  facet: 'application' as const,
  prompt: 'Question ' + skill,
  solution: 'private answer',
  rubric: ['private criterion'],
  points: skill ? 4 : 6,
}))
const draft = { complete: true, questions }
const options = { length: 'aligned' as const, minutes: 30 }
const start = 100000
const correct = async (s: StoredPractice, _user: string, answer: string) => {
  const q = s.current!
  s.history.push({
    skill: q.skill,
    phase: 'cumulative',
    prompt: q.prompt,
    level: 'exam',
    assisted: false,
    answer,
    at: '2026-12-13',
    verdict: 'correct',
    feedback: 'Yes',
  })
}
test('time starts after generation, answer keys and study context stay off the active paper', () => {
  const s = plan()
  s.papers = [{ title: 'Final', text: 'private original' }]
  installMock(s, options, draft, start)
  assert.equal(s.mock?.deadline, start + 1800000)
  assert.equal(studentView(s)?.mock?.items.length, 2)
  assert.doesNotMatch(JSON.stringify(studentView(s)), /private|mockKeys|stagedGrades/)
  assert.throws(() => installMock(s, options, draft), /already/)
})
test('a generated exam must cover every selected topic, without adding questions outside the scope', () => {
  const s = plan(),
    one = { complete: true, questions: questions.slice(0, 1) }
  assert.throws(() => installMock(s, options, one), /cover/)
  assert.throws(() => installMock(s, { ...options, skills: [0] }, draft), /verified/)
  assert.throws(() => installMock(s, options, { ...draft, complete: false }), /complete/)
  installMock(s, { ...options, skills: [0], minutes: null }, one, start)
  assert.equal(s.mock?.deadline, null)
})
test('original questions must exist in the source in order', () => {
  const s = plan()
  s.papers = [{ title: 'Midterm', text: 'Question 0\n\nQuestion 1' }]
  assert.throws(
    () => installMock(s, { ...options, original: 0 }, { ...draft, questions: questions.slice().reverse() }),
    /match/,
  )
  installMock(s, { ...options, original: 0 }, draft)
  assert.equal(s.mock?.source, 'Midterm')
})
test('stale requests and attempts after the deadline cannot change the last saved draft', () => {
  const s = plan()
  installMock(s, options, draft, start)
  const m = s.mock!,
    a = { id: m.items[0].id, answer: 'on time', marked: true }
  assert.throws(() => saveDraft(s, 'wrong', [a], false, start), /active/)
  saveDraft(s, m.id, [a], false, start + 1)
  assert.equal(m.items[0].marked, true)
  saveDraft(s, m.id, [{ ...a, answer: 'too late' }], false, m.deadline! + 4000)
  assert.equal(m.submitted, m.deadline)
  assert.equal(m.items[0].answer, 'on time')
  assert.throws(() => saveDraft(s, m.id, [], true), /submitted/)
})
test('partial grading is private, survives failures and does not replace a paused topic round', async () => {
  const s = plan()
  s.current = { skill: 0, id: 'active', level: 'exam', prompt: 'Explain', hint: null }
  s.key = { solution: 'private answer', accepted: ['a'] }
  installMock(s, options, draft, start)
  const m = s.mock!
  await assert.rejects(gradeNext(s, m.id, 'u', correct), /Submit/)
  saveDraft(
    s,
    m.id,
    m.items.map((q) => ({ ...q, answer: 'a' })),
    true,
    start + 50,
  )
  await gradeNext(s, m.id, 'u', correct)
  assert.equal(m.graded, 1)
  assert.equal(s.history.length, 0)
  assert.doesNotMatch(JSON.stringify(studentView(s)), /private/)
  await assert.rejects(
    gradeNext(s, m.id, 'u', async () => {
      throw Error('interrupted')
    }),
  )
  const resumed = structuredClone(s)
  await gradeNext(resumed, m.id, 'u', correct)
  assert.equal(resumed.current?.id, 'active')
  assert.equal(resumed.key?.solution, 'private answer')
  assert.equal(resumed.mock, undefined)
  assert.equal(resumed.history.length, 2)
  assert.equal(resumed.results?.length, 1)
  assert.equal(roundAttempts(resumed).length, 0)
  assert.equal(nextQuestion(resumed)?.skill, 0)
  assert.equal(examMetrics(resumed).readiness, 0)
  assert.equal(score(m.items, resumed.history).percent, 100)
  await assert.rejects(gradeNext(resumed, m.id, 'u', correct), /active/)
})
test('unanswered items score zero without erasing prior proof; assessed errors still reveal gaps', async () => {
  const s = plan()
  for (const skill of [0, 1])
    for (const phase of ['topic', 'cumulative'] as const)
      s.history.push({
        skill,
        phase,
        prompt: 'Test ' + phase + skill,
        level: 'exam',
        verdict: 'correct',
        assisted: false,
        feedback: 'Yes',
        at: '2026-12-12',
      })
  installMock(s, options, draft, start)
  const m = s.mock!
  assert.equal(m.before, 100)
  saveDraft(s, m.id, [{ ...m.items[0], answer: 'half' }], true, start + 20)
  await gradeNext(s, m.id, 'u', async (work, user, answer) => {
    await correct(work, user, answer)
    Object.assign(work.history[0], { verdict: 'partial', credit: 0.5 })
  })
  await gradeNext(s, m.id, 'u', async () => {
    throw Error('Should not grade a blank answer')
  })
  const result = s.results![0]
  assert.equal(result.after, 50)
  assert.equal(result.grades[1].kind, 'omission')
  assert.equal(result.grades[1].questionId, m.items[1].id)
  assert.equal(score(m.items, result.grades).percent, 30)
  result.grades[1].verdict = 'unclear'
  assert.deepEqual(score(m.items, result.grades), { percent: 50, total: 6, earned: 3, pending: 1 })
})
test('repeating an original paper earns a practice score without providing fresh mastery evidence', async () => {
  const s = plan()
  s.papers = [{ title: 'Midterm', text: 'Question 0\n\nQuestion 1' }]
  for (const q of questions) {
    s.history.push({
      skill: q.skill,
      phase: 'topic',
      prompt: q.prompt,
      level: 'exam',
      verdict: 'correct',
      assisted: false,
      feedback: 'Yes',
      at: '2026-12-12',
    })
  }
  installMock(s, { ...options, original: 0 }, draft, start)
  const m = s.mock!
  assert.ok(m.items.every((q) => q.repeated))
  saveDraft(s, m.id, m.items.map((q) => ({ ...q, answer: 'a' })), true, start + 50)
  await gradeNext(s, m.id, 'u', correct)
  await gradeNext(s, m.id, 'u', correct)
  assert.equal(score(m.items, s.results![0].grades).percent, 100)
  assert.ok(s.results![0].grades.every((g) => g.repeated))
  assert.ok(s.results![0].grades.every((g) => g.facet === 'application'))
  assert.equal(examMetrics(s).readiness, 0)
})
test('targeted practice cannot drop topics from the next recommended round', () => {
  const s = plan()
  assert.equal(practiceTarget(s, [500], 'topic'), null)
  assert.equal(practiceTarget(s, [0, 1], 'topic'), null)
  s.round = practiceTarget(s, [1], 'reinforcement')!
  s.history.push({
    skill: 1,
    level: 'exam',
    phase: 'reinforcement',
    prompt: 'Explain',
    at: '2026-12-10',
    verdict: 'correct',
    assisted: false,
    feedback: 'OK',
  })
  assert.deepEqual(followingRound(s)?.skills, [0])
  assert.equal(topicProgress(s).filter((t) => t.attempted).length, 1)
})
