// Note taking, the part every side shares (app/lib/notes.ts): what may be kept as a note's file, what may be kept
// as an entry of its handwriting, and what a page shows of its entries.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanInkEntry, isClassDate, isInkEntry, isNoteDetails, isNoteId, lastPageOf, MAX_POINTS, newId, noteLink, noteTitle, todayLocal, visibleInk, type InkEntry, type InkMark } from '../app/lib/notes'

const ID = '2d9a1c3e-6b7f-4a10-9c2d-0f1e2a3b4c5d'
const OTHER = '7e1f0a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b'
const file = (fields: Record<string, unknown> = {}) => ({ id: ID, topic: 'Conditional probability', class_date: '2026-11-15', course_id: null, material_id: null, lesson_id: null, as_lecture: false, ...fields })
const stroke = (id: string, time: number, page = 1): InkEntry => ({ id, page, time, mark: { kind: 'ink', ink: 'forest', points: [[10, 20, 50], [30, 40, 60]] } })

describe('a note’s file', () => {
  test('is unfiled, class notes of a course (with a lecture or none), or a lecture of its own', () => {
    assert.ok(isNoteDetails(file()))
    assert.ok(isNoteDetails(file({ topic: '' })))
    assert.ok(isNoteDetails(file({ course_id: 3 })))
    assert.ok(isNoteDetails(file({ course_id: 3, material_id: 301 })))
    assert.ok(isNoteDetails(file({ course_id: 3, lesson_id: 12 })))
    assert.ok(isNoteDetails(file({ course_id: 3, as_lecture: true })))
  })

  test('is nothing else: no lecture without a course, one lecture at most, and a lecture of its own goes with none', () => {
    for (const bad of [
      { material_id: 301 },
      { lesson_id: 12 },
      { as_lecture: true },
      { course_id: 3, material_id: 301, lesson_id: 12 },
      { course_id: 3, material_id: 301, as_lecture: true },
      { course_id: 3, lesson_id: 12, as_lecture: true },
      { course_id: 0 },
      { course_id: -3 },
      { course_id: 3.5 },
      { course_id: '3' },
      { material_id: undefined },
      { as_lecture: 'yes' },
      { topic: 12 },
      { topic: 'x'.repeat(161) },
      { class_date: '2026-02-30' },
      { class_date: '2026-2-3' },
      { class_date: '0026-11-15' },
      { class_date: 20261115 },
    ])
      assert.equal(isNoteDetails(file(bad)), false, JSON.stringify(bad))
    for (const bad of [null, undefined, 'note', 12, []]) assert.equal(isNoteDetails(bad), false, String(bad))
    assert.ok(isNoteDetails(file({ topic: 'x'.repeat(160) })))
  })

  test('has a day that exists', () => {
    assert.ok(isClassDate('2026-11-15'))
    assert.ok(isClassDate('2028-02-29'))
    for (const bad of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-11-31', '26-11-15', '2026-11-15T00:00:00Z', '', null, 20261115]) assert.equal(isClassDate(bad), false, String(bad))
  })

  test('is named by its topic, and says which lecture it goes with as the address does', () => {
    assert.equal(noteTitle({ topic: '  Bayes’ rule ' }), 'Bayes’ rule')
    assert.equal(noteTitle({ topic: '   ' }), 'Untitled note')
    assert.equal(noteLink({ material_id: 301, lesson_id: null }), 'm-301')
    assert.equal(noteLink({ material_id: null, lesson_id: 12 }), 'l-12')
    assert.equal(noteLink({ material_id: null, lesson_id: null }), '')
  })

  test('gets an id any device can choose, and today’s date where the student is', () => {
    const ids = new Set(Array.from({ length: 200 }, newId))
    assert.equal(ids.size, 200)
    for (const id of ids) assert.ok(isNoteId(id), id)
    assert.equal(isNoteId('not-an-id'), false)
    assert.equal(isNoteId(ID.replace('-4a10-', '-1a10-')), false)
    // The local day, not the day in Greenwich: late in the evening it is still today.
    assert.equal(todayLocal(new Date(2026, 10, 15, 23, 59)), '2026-11-15')
    assert.equal(todayLocal(new Date(2026, 0, 5, 0, 1)), '2026-01-05')
  })
})

describe('an entry of handwriting', () => {
  const entry = (mark: unknown, fields: Record<string, unknown> = {}) => ({ id: ID, page: 1, time: 1796000000000, mark, ...fields })

  test('is a stroke of ink, the erasing of a stroke, or a new page', () => {
    assert.ok(isInkEntry(entry({ kind: 'ink', ink: 'forest', points: [[0, 0, 0]] })))
    assert.ok(isInkEntry(entry({ kind: 'ink', ink: 'blue', points: [[1000, 1250, 100]] })))
    assert.ok(isInkEntry(entry({ kind: 'ink', ink: 'graphite', points: Array.from({ length: MAX_POINTS }, () => [5, 5, 50]) })))
    assert.ok(isInkEntry(entry({ kind: 'erase', target: OTHER })))
    assert.ok(isInkEntry(entry({ kind: 'page' }, { page: 9999 })))
  })

  test('is nothing else', () => {
    for (const mark of [
      null,
      'ink',
      {},
      { kind: 'ink', ink: 'red', points: [[1, 1, 1]] },
      { kind: 'ink', ink: 'constructor', points: [[1, 1, 1]] },
      { kind: 'ink', ink: 'forest', points: [] },
      { kind: 'ink', ink: 'forest', points: 'M 1 1' },
      { kind: 'ink', ink: 'forest', points: [[1, 1]] },
      { kind: 'ink', ink: 'forest', points: [[1, 1, 1, 1]] },
      { kind: 'ink', ink: 'forest', points: [[1001, 1, 1]] },
      { kind: 'ink', ink: 'forest', points: [[1, 1251, 1]] },
      { kind: 'ink', ink: 'forest', points: [[1, 1, 101]] },
      { kind: 'ink', ink: 'forest', points: [[-1, 1, 1]] },
      { kind: 'ink', ink: 'forest', points: [[1.5, 1, 1]] },
      { kind: 'ink', ink: 'forest', points: [['1', 1, 1]] },
      { kind: 'ink', ink: 'forest', points: Array.from({ length: MAX_POINTS + 1 }, () => [5, 5, 50]) },
      { kind: 'erase' },
      { kind: 'erase', target: 'that one' },
      { kind: 'text', text: 'hello' },
    ])
      assert.equal(isInkEntry(entry(mark)), false, JSON.stringify(mark)?.slice(0, 70))
    const mark = { kind: 'page' }
    for (const fields of [{ id: 'x' }, { id: 12 }, { page: 0 }, { page: 10000 }, { page: 1.5 }, { page: '1' }, { time: -1 }, { time: 1.5 }, { time: 8.64e15 + 1 }, { time: '0' }])
      assert.equal(isInkEntry(entry(mark, fields)), false, JSON.stringify(fields))
    for (const bad of [null, undefined, 'entry', 3]) assert.equal(isInkEntry(bad), false)
  })

  test('is kept with what an entry has and nothing that came with it', () => {
    const arrived = { id: ID.toUpperCase(), page: 2, time: 5, mark: { kind: 'ink', ink: 'forest', points: [[1, 2, 3]], onload: 'x' }, extra: true } as unknown as InkEntry
    assert.ok(isInkEntry(arrived))
    assert.deepEqual(cleanInkEntry(arrived), { id: ID, page: 2, time: 5, mark: { kind: 'ink', ink: 'forest', points: [[1, 2, 3]] } })
    assert.deepEqual(cleanInkEntry({ id: ID, page: 1, time: 1, mark: { kind: 'erase', target: OTHER, more: 1 } as InkMark }), { id: ID, page: 1, time: 1, mark: { kind: 'erase', target: OTHER } })
    assert.deepEqual(cleanInkEntry({ id: ID, page: 3, time: 1, mark: { kind: 'page', more: 1 } as InkMark }), { id: ID, page: 3, time: 1, mark: { kind: 'page' } })
  })
})

describe('what a page shows', () => {
  const a = stroke('00000000-0000-4000-8000-00000000000a', 30)
  const b = stroke('00000000-0000-4000-8000-00000000000b', 10)
  const c = stroke('00000000-0000-4000-8000-00000000000c', 10)
  const elsewhere = stroke('00000000-0000-4000-8000-00000000000d', 5, 2)
  const erase = (target: string, page = 1): InkEntry => ({ id: newId(), page, time: 99, mark: { kind: 'erase', target } })

  test('is its ink in the order it was written, whatever order the entries arrived in', () => {
    assert.deepEqual(visibleInk([a, c, elsewhere, b], 1).map((s) => s.id), [b.id, c.id, a.id])
    assert.deepEqual(visibleInk([a, c, elsewhere, b], 2).map((s) => s.id), [elsewhere.id])
    assert.deepEqual(visibleInk([a, b], 3), [])
  })

  test('is less what was erased, and an erasing that arrives before its stroke still holds', () => {
    assert.deepEqual(visibleInk([erase(a.id), a, b], 1).map((s) => s.id), [b.id])
    // Erasing on another page erases nothing here; erasing twice is erasing once; new pages draw nothing.
    assert.deepEqual(visibleInk([a, erase(a.id, 2)], 1).map((s) => s.id), [a.id])
    assert.deepEqual(visibleInk([a, b, erase(b.id), erase(b.id), { id: newId(), page: 1, time: 1, mark: { kind: 'page' } }], 1).map((s) => s.id), [a.id])
  })

  test('a note’s last page is the furthest one anything was put on, and a note has one page before anything is', () => {
    assert.equal(lastPageOf([]), 1)
    assert.equal(lastPageOf([a, elsewhere]), 2)
    assert.equal(lastPageOf([a, { page: 7 }, elsewhere]), 7)
  })
})
