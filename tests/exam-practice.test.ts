import { strict as assert } from 'node:assert'
import test from 'node:test'
import {
  sampleText,
  retryableAnswer,
  initialPractice,
  examMetrics,
  followingRound,
  nextQuestion,
  practiceNavigation,
  roundProgress,
  skillProof,
  type Evidence,
  type PracticeState,
} from '../app/lib/exam-practice'
import { materialRoles } from '../app/lib/material-types'
import {
  retryExam,
  recordExamGrade,
  revealExamSolution,
  sourceInput,
  studentView,
  type StoredPractice,
} from '../app/lib/server/exam-practice'
import type { Graded } from '../app/lib/server/grading'

test('Exam Readiness keeps each course material type, including earlier practice exam requests', () => {
  const source = { kind: 'material', id: 1 }
  for (const role of materialRoles) assert.deepEqual(sourceInput.parse({ ...source, role }), { ...source, role })
  assert.equal(sourceInput.safeParse({ ...source, role: 'unknown_type' }).success, false)
})

function practice() {
  const skills = ['Fairness', 'Fairness', 'Privacy'].map((topic, i) => ({
    topic,
    name: 'Skill ' + i,
    context: 'Course context',
    source: 'Lecture',
    quote: 'Evidence',
  }))
  return initialPractice('Final', { profile: 'Show steps', basis: 'practice', sources: ['Lecture'], skills })
}
function record(s: PracticeState, overrides: Partial<Evidence> = {}) {
  const target = nextQuestion(s)
  assert.ok(target)
  s.history.push({
    ...target,
    phase: s.round.phase,
    prompt: 'Question ' + s.history.length,
    at: '2026-12-09',
    assisted: false,
    verdict: 'correct',
    feedback: 'OK',
    ...overrides,
  })
}
function advance(s: PracticeState) {
  const next = followingRound(s)
  assert.ok(next)
  s.round = next
}

test('100% requires distinct independent exam-level evidence across every confirmed skill', () => {
  const s = practice()
  assert.deepEqual(s.round.skills, [0, 1])
  record(s)
  assert.equal(examMetrics(s).readiness, 0)
  record(s)
  assert.equal(nextQuestion(s), null)
  advance(s)
  assert.deepEqual(s.round.skills, [2])
  record(s)
  advance(s)
  assert.equal(s.round.phase, 'cumulative')
  record(s)
  assert.equal(examMetrics(s).readiness, 33)
  assert.equal(nextQuestion(s)?.skill, 2) // switches topic before asking the other fairness skill
  record(s)
  record(s)
  assert.equal(examMetrics(s).readiness, 100)
  assert.equal(followingRound(s), null)
})

test('a hint adds a foundation follow-up and reinforcement before mixed practice', () => {
  const s = practice()
  record(s, { assisted: true })
  assert.deepEqual(nextQuestion(s), { skill: 0, level: 'foundation' })
  record(s)
  record(s)
  advance(s)
  record(s)
  advance(s)
  assert.deepEqual(s.round, { phase: 'reinforcement', skills: [0], start: 4 })
  const m = examMetrics(s)
  assert.equal(m.covered, 3)
  assert.equal(m.assisted, 1)
  assert.equal(m.examLevel, 3)
  assert.equal(m.independentCorrect, 3)
  assert.equal(m.mastered, 0)
  record(s)
  advance(s)
  assert.equal(s.round.phase, 'cumulative')
})

test('reused questions, ambiguous grading and later missed answers cannot confirm a skill', () => {
  const s = practice()
  record(s)
  const first = s.history[0]
  s.history.push({ ...first, phase: 'cumulative', prompt: '  QUESTION 0 ' })
  assert.equal(skillProof(s.history, 0).mastered, false)
  s.history.push({ ...first, phase: 'cumulative', prompt: 'New case', verdict: 'unclear' })
  assert.equal(skillProof(s.history, 0).mastered, false)
  s.history.push({ ...first, phase: 'cumulative', prompt: 'New case 2' })
  assert.equal(skillProof(s.history, 0).mastered, true)
  s.history.push({ ...first, verdict: 'partial' })
  assert.equal(skillProof(s.history, 0).count, 0)
})

test('the browser view withholds the active rubric and source sampling includes both ends', () => {
  const state = { ...practice(), key: { accepted: ['secret'], solution: 'secret' } }
  assert.ok(!JSON.stringify(studentView(state)).includes('secret'))
  const text = 'a'.repeat(200) + 'b'.repeat(200) + 'c'.repeat(200)
  const sample = sampleText(text, 100)
  assert.ok(sample.startsWith('a') && sample.includes('b') && sample.endsWith('c') && sample.length <= 100)
})

test('asking for the solution records assistance and returns a new foundation question', () => {
  const s = {
    ...practice(),
    current: { id: 'q', skill: 0, level: 'exam' as const, prompt: 'Explain the method', hint: null },
    key: { accepted: ['a'], solution: 'Worked steps' },
  }
  revealExamSolution(s)
  assert.equal(s.history[0].correction, 'Worked steps')
  assert.equal(s.history[0].assisted, true)
  assert.equal(s.history[0].kind, 'solution_view')
  assert.equal(s.history[0].verdict, 'unclear')
  assert.equal(examMetrics(s).attempts, 0)
  assert.equal(examMetrics(s).mastered, 0)
  assert.equal(nextQuestion(s)?.level, 'foundation')
})

test('optional learning actions and assisted answers preserve previously demonstrated knowledge', () => {
  const s: StoredPractice = { ...practice(), approved: true, key: null }
  record(s)
  const first = s.history[0]
  s.history.push({ ...first, phase: 'cumulative', prompt: 'A fresh application' })
  assert.equal(skillProof(s.history, 0).mastered, true)
  for (const verdict of ['correct', 'partial', 'incorrect'] as const) {
    s.history.push({ ...first, prompt: 'Assisted practice ' + verdict, assisted: true, verdict })
    assert.equal(skillProof(s.history, 0).mastered, true)
  }
  const before = examMetrics(s)
  s.current = { id: 'solution', skill: 0, level: 'exam', prompt: 'Show this example', hint: null }
  s.key = { accepted: ['a'], solution: 'Worked steps' }
  revealExamSolution(s)
  assert.equal(skillProof(s.history, 0).mastered, true)
  assert.deepEqual(examMetrics(s), before)
  // Old saved solution views and blank mock items are recognized without a migration.
  s.history.push({ ...first, assisted: true, verdict: 'incorrect', correction: 'Worked steps' })
  s.history.push({ ...first, mockId: 'legacy', answer: '', verdict: 'incorrect' })
  assert.equal(skillProof(s.history, 0).mastered, true)
  assert.deepEqual(examMetrics(s), before)
  s.history.push({ ...first, prompt: 'A new independent test', verdict: 'incorrect' })
  assert.equal(skillProof(s.history, 0).mastered, false)
})

test('repeating a familiar question in a mixed round cannot supply the mixed demonstration', () => {
  const s = practice()
  record(s)
  const first = s.history[0]
  s.history.push({ ...first, phase: 'cumulative' })
  s.history.push({ ...first, prompt: 'A different topic-round question' })
  assert.deepEqual(skillProof(s.history, 0), { count: 2, mastered: false })
  s.history.push({ ...first, prompt: 'A new mixed application', phase: 'cumulative' })
  assert.equal(skillProof(s.history, 0).mastered, true)
})

const correctGrade: Graded = {
  verdict: 'correct',
  criteria: [{ point: 'Uses the relevant method', met: true }],
  rubricMet: 1,
  rubricTotal: 1,
  errorTag: null,
  feedback: 'The method and result are correct.',
  grader: 'model',
  graderVersion: 'test-grader',
  doubleGraded: true,
  needsReview: false,
  confidence: null,
  ambiguity: 'none',
}

test('inconclusive grading neither lowers difficulty nor leaks feedback, and clarification stays independent', async () => {
  const s: StoredPractice = {
    ...practice(),
    approved: true,
    current: { id: 'uncertain', skill: 0, level: 'exam', prompt: 'A readable calculation', hint: null },
    key: { accepted: ['a'], solution: 'Private worked solution' },
  }
  recordExamGrade(s, 'My calculation', false, { ...correctGrade, needsReview: true, doubleGraded: false })
  assert.equal(s.history[0].verdict, 'unclear')
  assert.equal(s.history[0].questionId, 'uncertain')
  assert.equal(s.history[0].facet, 'conceptual', 'legacy questions do not manufacture application evidence')
  assert.equal(s.history[0].correction, undefined)
  assert.equal(s.history[0].criteria, undefined)
  assert.equal(s.history[0].credit, undefined)
  assert.equal(examMetrics(s).attempts, 0)
  assert.deepEqual(nextQuestion(s), { skill: 1, level: 'exam' })
  await retryExam(s, 'student')
  assert.equal(s.current?.clarification, true)
  const clarifiedId = s.current?.id
  recordExamGrade(s, 'The same calculation written clearly', false, correctGrade)
  const resolved = s.history.at(-1)!
  assert.equal(resolved.questionId, clarifiedId)
  assert.equal(resolved.assisted, false)
  assert.equal(resolved.retry, true)
  assert.equal(resolved.clarification, true)
  assert.equal(resolved.grading?.graderVersion, 'test-grader')
  assert.equal(examMetrics(s).independentCorrect, 1)
  assert.equal(skillProof(s.history, 0).count, 1)
  assert.equal(roundProgress(s).number, 1)
})

test('any unclear verdict withholds solutions, and actual help remains assisted through clarification', async () => {
  const s: StoredPractice = {
    ...practice(),
    approved: true,
    current: { id: 'helped', skill: 0, level: 'exam', prompt: 'A calculation', hint: 'Try the definition' },
    key: { accepted: ['a'], solution: 'Private worked solution' },
  }
  recordExamGrade(s, 'Unclear answer', false, { ...correctGrade, verdict: 'unclear', needsReview: false })
  assert.equal(s.history[0].correction, undefined)
  assert.equal(s.history[0].assisted, true)
  assert.deepEqual(nextQuestion(s), { skill: 1, level: 'exam' })
  await retryExam(s, 'student')
  assert.equal(s.current?.clarification, undefined)
  recordExamGrade(s, 'Corrected answer', false, correctGrade)
  assert.equal(s.history.at(-1)?.assisted, true)
  assert.equal(skillProof(s.history, 0).count, 0)
})

test('retrying a previously saved answer reopens the exact question and preserves its round and evidence', async () => {
  const s: StoredPractice = { ...practice(), approved: true, key: null }
  const prompt = 'Estimate P(next | we build) using counts 9 and 20. Show your calculation.'
  record(s, { prompt, answer: 'Use the count ratio.', verdict: 'partial', correction: '9 / 20 = 0.45.' })
  const first = structuredClone(s.history[0])
  const target = nextQuestion(s)
  await retryExam(s, 'student')
  assert.equal(s.current?.prompt, prompt)
  assert.equal(s.current?.retry, true)
  assert.equal(s.key?.solution, first.correction)
  assert.deepEqual(s.history, [first])
  assert.equal(retryableAnswer(s), null)
  assert.ok(!Object.hasOwn(studentView(s)!, 'key'))
  const oldAttemptId = s.current?.id
  revealExamSolution(s)
  assert.equal(s.history[1].retry, true)
  assert.equal(s.history[1].assisted, true)
  assert.deepEqual(nextQuestion(s), target)
  await retryExam(s, 'student')
  assert.notEqual(s.current?.id, oldAttemptId)
  assert.equal(s.current?.prompt, prompt)
  assert.deepEqual(s.history[0], first)

  revealExamSolution(s)
  s.round = { phase: 'cumulative', skills: [0], start: s.history.length }
  await assert.rejects(retryExam(s, 'student'), /no longer available/)
})

test('resuming a round counts a foundation question once and keeps the retry on the same number', () => {
  const s = practice()
  function position() {
    const { number, total } = roundProgress(s)
    return [number, total]
  }
  assert.equal(practiceNavigation(s).label, 'Start first round')
  const original = { id: '1', skill: 0, prompt: 'Question 0', hint: null, level: 'exam' as const }
  s.current = original
  assert.equal(practiceNavigation(s).label, 'Resume practice')
  assert.deepEqual(position(), [1, 2])
  s.current = null
  record(s, { verdict: 'incorrect' })
  assert.equal(practiceNavigation(s).label, 'Resume practice')
  assert.deepEqual(position(), [1, 3])
  s.current = { ...original, retry: true }
  assert.deepEqual(position(), [1, 3])
  s.current = null
  s.history.push({ ...s.history[0], retry: true, assisted: true, verdict: 'correct' })
  assert.deepEqual(position(), [1, 3])
  s.current = { ...original, id: '2', level: 'foundation' }
  assert.deepEqual(position(), [2, 3])
  s.current = null
  record(s)
  assert.deepEqual(position(), [2, 3])
  record(s)
  assert.deepEqual(position(), [3, 3])
  assert.equal(practiceNavigation(s).label, 'Start next round')
})

test('a resumed cumulative round ignores mock answers and earlier rounds', () => {
  const s = practice()
  record(s)
  record(s)
  advance(s)
  record(s)
  advance(s)
  assert.equal(s.round.phase, 'cumulative')
  record(s)
  s.history.push({ ...s.history[0], mockId: 'paper', phase: 'cumulative' })
  const next = nextQuestion(s)
  assert.ok(next)
  s.current = { ...next, id: 'next', prompt: 'A different question', hint: null }
  const { number, total } = roundProgress(s)
  assert.deepEqual([number, total], [2, 3])
  assert.equal(practiceNavigation(s).label, 'Resume practice')
})
