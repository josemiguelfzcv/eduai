import { test } from 'node:test'
import assert from 'node:assert/strict'
import { machineLearning } from '../app/lyceum/machine-learning'
import { appendEntry, nextLesson, reviewQueue, streak, type Entry } from '../app/lyceum/progress'

const entry = (kind: Entry['kind'], day: string): Entry => ({
  course: 'probability',
  lesson: kind === 'enroll' ? -1 : 0,
  kind,
  day,
})

test('a return visit reviews a completed skill at one, three and seven day intervals', () => {
  let log = [entry('complete', '2028-02-28')]
  assert.equal(reviewQueue(log, '2028-02-28').length, 0)
  assert.equal(reviewQueue(log, '2028-02-29')[0].lesson, 0)
  log = appendEntry(log, entry('review', '2028-02-29'))
  assert.equal(reviewQueue(log, '2028-03-02').length, 0)
  assert.equal(reviewQueue(log, '2028-03-03').length, 1)
  log = appendEntry(log, entry('review', '2028-03-03'))
  assert.equal(reviewQueue(log, '2028-03-09').length, 0)
  assert.equal(reviewQueue(log, '2028-03-10').length, 1)
})

test('enrollment and repeated completion do not inflate daily activity', () => {
  const log = [entry('enroll', '2026-12-03'), entry('complete', '2026-12-04'), entry('review', '2026-12-05')]
  assert.deepEqual(appendEntry(log, entry('complete', '2026-12-05')), log)
  assert.deepEqual(appendEntry(log, entry('review', '2026-12-05')), log)
  assert.equal(streak(log, '2026-12-06'), 2)
  assert.equal(streak(log, '2026-12-07'), 0)
})

test('machine learning resumes at the earliest unfinished stop after an out-of-order checkpoint', () => {
  const event = (lesson: number): Entry => ({
    kind: 'complete',
    course: machineLearning.id,
    day: '2026-12-05',
    lesson,
  })
  assert.equal(machineLearning.lessons.length, 12)
  const log = [event(2), event(0)]
  assert.equal(nextLesson(machineLearning, log), 1)
  const done = machineLearning.lessons.map((_, i) => event(i))
  assert.equal(nextLesson(machineLearning, done), -1)
  assert.equal(reviewQueue(done, '2026-12-06').length, 12)
})
