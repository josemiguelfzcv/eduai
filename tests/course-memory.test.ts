import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { courseMemory, inCourseOrder, readState, taughtBefore, type LessonLike } from '../app/lib/adaptive/course-memory'
import { EARLIER, LATER, LECTURES, TARGET } from '../bench/adaptive/course'

// Course Memory: what the lectures of a course have already taught, read from what Lyceo keeps (the course's order,
// each lesson's plan, how far it was read). It says what was taught and what was read, never what is known, and a
// lecture's memory holds only the lectures before it.

const rows = LECTURES.map((l) => ({ id: l.id, title: l.title, sequence: l.sequence, lecture_date: null, created_at: '2026-09-01T10:00:00Z' }))
const lesson = (id: number, completed: number | 'all', opened = true): LessonLike => {
  const l = LECTURES.find((x) => x.id === id)!
  return { outline: l.sections.map((s) => ({ id: s })), plan: l.plan as LessonLike['plan'], completed: completed === 'all' ? l.sections : l.sections.slice(0, completed), openedAt: opened ? '2026-11-10T10:00:00Z' : null }
}
const skillsOf = new Map(LECTURES.map((l) => [l.id, l.skills.map((s) => s.id)]))
const memory = (lessons: [number, LessonLike][], targetId = TARGET.id) => courseMemory({ courseName: 'CSCI 136', targetId, lectures: rows, lessons: new Map(lessons), skillsOf })

describe('the course in order', () => {
  test('lectures are ordered by the student’s order, then the lecture date, then when they were added', () => {
    const order = inCourseOrder([
      { id: 'c', sequence: null, lecture_date: null, created_at: '2026-01-03' },
      { id: 'b', sequence: null, lecture_date: '2026-02-01', created_at: '2026-01-09' },
      { id: 'a', sequence: 2, lecture_date: null, created_at: '2026-01-08' },
      { id: 'd', sequence: 1, lecture_date: null, created_at: '2026-01-09' },
    ])
    assert.deepEqual(order.map((x) => x.id), ['d', 'a', 'b', 'c'])
  })

  test('a lecture’s memory holds the lectures before it, in order, and never one after it', () => {
    const m = memory([[5, lesson(5, 'all')], [6, lesson(6, 'all')], [8, lesson(8, 'all')]])
    assert.deepEqual([m.position, m.total], [3, 4])
    assert.deepEqual(m.earlier.map((l) => [l.position, l.title]), EARLIER.map((l, i) => [i + 1, l.title]))
    const told = JSON.stringify(m)
    for (const later of LATER) {
      assert.equal(told.includes(later.title), false, later.title)
      for (const s of later.skills) assert.equal(m.earlier.some((l) => l.skillIds.includes(s.id)), false)
    }
  })

  test('the first lecture has nothing before it, and a material that is not one of the lectures has no place', () => {
    assert.deepEqual([memory([], 5).position, memory([], 5).earlier], [1, []])
    assert.deepEqual([memory([], 999).position, memory([], 999).earlier], [null, []])
  })
})

describe('what was taught, and what was read', () => {
  test('a lecture’s concepts, results, notation, examples and figures come from the plan of its lesson', () => {
    const [search, trees] = memory([[5, lesson(5, 'all')], [6, lesson(6, 'all')]]).earlier
    assert.deepEqual(search.concepts.map((c) => c.name), ['Binary search', 'The cost of binary search'])
    assert.match(search.concepts[1].keyResult ?? '', /log_2 n/)
    assert.deepEqual(search.notation.map((n) => n.symbol), ['$n$', '$lo, hi$'])
    // The lecture's own example and the routes Lyceo planned: both are what later lectures can build on.
    assert.ok(search.examples.includes('Searching a sorted array of 11 keys for 37.'))
    assert.ok(search.examples.some((e) => e.startsWith('Guessing a number')))
    assert.deepEqual(trees.skillIds, [103, 104])
    assert.deepEqual(search.figures, [])
  })

  test('the figures a plan gave its concepts are kept with the concept each was for', () => {
    const withFigure: LessonLike = { ...lesson(5, 'all'), plan: { concepts: [{ name: 'Binary search', figure: { type: 'bst_search' } }] } }
    assert.deepEqual(memory([[5, withFigure]]).earlier[0].figures, [{ type: 'bst_search', concept: 'Binary search' }])
  })

  test('a lecture whose lesson was never planned is known by its title and its skills only', () => {
    const [search] = memory([]).earlier
    assert.deepEqual([search.read, search.concepts, search.notation, search.examples], ['unread', [], [], []])
    assert.deepEqual(search.skillIds, [101, 102])
  })

  test('read, started and unread come from the sections completed, never from the plan existing', () => {
    assert.equal(readState(null), 'unread')
    assert.equal(readState(lesson(5, 0, false)), 'unread')
    assert.equal(readState(lesson(5, 0)), 'started')
    assert.equal(readState(lesson(5, 2)), 'started')
    assert.equal(readState(lesson(5, 'all')), 'read')
    // A section the lesson no longer has doesn't count as read.
    assert.equal(readState({ ...lesson(5, 0), completed: ['gone', 'also-gone', 'x', 'y'] }), 'started')
  })

  test('each earlier skill is found in the lecture that first taught it', () => {
    const before = taughtBefore(memory([[5, lesson(5, 'all')]]))
    assert.deepEqual([...before.keys()].sort(), [101, 102, 103, 104])
    assert.deepEqual([before.get(101)?.title, before.get(101)?.read, before.get(104)?.read], ['Binary search on sorted arrays', 'read', 'unread'])
    assert.equal(before.has(TARGET.skills[0].id), false)
  })

  test('nothing in a course memory says what the student knows', () => {
    const told = JSON.stringify(memory([[5, lesson(5, 'all')], [6, lesson(6, 'all')]]))
    assert.doesNotMatch(told, /confirmed|mastered|known|difficulty|state/i)
  })
})
