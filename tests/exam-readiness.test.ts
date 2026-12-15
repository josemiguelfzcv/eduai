import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AcademyCourse, DatedDeadline, IdeaSummary } from '../app/lib/academy'
import { examChoices, examTopics, nextPractice, reviewBeforeExam, upcomingExams } from '../app/lib/exam-readiness'
import { STATE_LABEL } from '../app/lib/mastery'

function idea(id: number, name: string, state: IdeaSummary['state'] = 'new'): IdeaSummary {
  return { id, name, state, label: STATE_LABEL[state], reason: '', next: null, objective: null }
}

test('shows upcoming exams and quizzes, including today, in calendar order', () => {
  const exam: DatedDeadline = { id: 1, kind: 'exam', courseId: 1, courseName: 'Probability', title: 'Midterm', daysLeft: 6, dueOn: '2026-12-10', topics: null, completedAt: null }
  assert.deepEqual(upcomingExams([
    exam, { ...exam, id: 5, kind: 'quiz', daysLeft: 0, dueOn: '2026-12-04' },
    { ...exam, id: 3, completedAt: '2026-12-03' }, { ...exam, id: 4, daysLeft: -1 }, { ...exam, id: 2, kind: 'assignment' },
  ]).map(e => e.id), [5, 1])
})

test('preserves unmatched exam topics and never credits similarly named or ambiguous ideas', () => {
  const ideas = [idea(1, 'Conditional probability'), idea(2, 'Bayes'), idea(3, 'BAYES'), idea(4, 'Mean, median and mode')]
  const topics = examTopics('  CONDITIONAL  probability, Chapter 3; Bayes\nMean, median and mode\nconditional probability\nProbability', ideas)
  assert.deepEqual(topics.map(t => t.idea?.id ?? null), [1, null, null, 4, null])
  assert.equal(topics[1].name, 'Chapter 3')
  assert.deepEqual(examTopics(null, ideas), [])
})

test('prioritizes missed topics for practice and schedules a proven topic when its review falls before the exam', () => {
  const confirmed = { ...idea(4, 'D', 'confirmed'), reviewDueOn: '2026-12-05' }
  const topics = examTopics('A, B, C, D, E', [idea(1, 'A'), idea(2, 'B', 'needs_practice'), idea(3, 'C', 'review'), confirmed])
  assert.equal(nextPractice(topics)?.id, 2)
  assert.equal(nextPractice(examTopics('D, E', [confirmed])), null)
  assert.deepEqual(reviewBeforeExam(topics, '2026-12-05'), { name: 'D', day: '2026-12-05' })
  assert.equal(reviewBeforeExam(topics, '2026-12-04'), null)
})

test('same-label deadlines reopen the saved plan and past saved exams remain selectable', () => {
  const course: AcademyCourse = { id: 6, name: 'Responsible AI', code: 'CSCI 382', term: null, createdAt: '' }
  const first: DatedDeadline = { id: 1, kind: 'exam', courseId: 6, courseName: course.name, title: 'Final exam', daysLeft: 0, dueOn: '2026-12-10', topics: 'everything from the class', completedAt: null }
  const twin = { ...first, id: 2 }
  const old = { ...first, id: 3, dueOn: '2026-10-01', completedAt: '2026-10-02', skills: 6 }
  const saved = [{ ...twin, skills: 44 }, old]
  const options = examChoices([first, twin], saved, [course], '2026-12-10')
  assert.equal(options.defaultExam?.id, 2)
  assert.deepEqual(options.exams.map(e => e.id), [1, 2, 3])
  assert.equal(options.counts.get(2), 44)
  assert.equal(options.counts.has(1), false)
  const tomorrow = examChoices([], saved, [course], '2026-12-11')
  assert.equal(tomorrow.defaultExam?.id, 2)
  assert.deepEqual(tomorrow.exams.map(e => e.id), [2, 3])
})
