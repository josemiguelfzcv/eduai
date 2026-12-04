import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { knowledgeParts, lessonProgress, unitLine } from '../app/lib/lesson-progress'
import type { SkillStateName } from '../app/lib/mastery'

// A lesson says "how far" about three things that are not each other: where the student is reading, what Lyceo has
// written, and what the student's answers show. The header of a lesson taught one unit at a time (LYCEO_LOOP) once
// said the furthest unit opened as if it were where the student was: a lecture read to its end and opened again at
// its first unit read "Unit 8 of 8". These are the three, counted apart.

const outline = Array.from({ length: 8 }, (_, i) => ({ id: `s${i + 1}`, title: `Unit ${i + 1}'s title`, minutes: 3 + i }))
const ids = outline.map((s) => s.id)
const skills = (...states: SkillStateName[]) => states.map((state) => ({ state }))
const of = (o: Partial<Parameters<typeof lessonProgress>[0]>) => lessonProgress({ outline, readingId: null, fallback: 's1', completed: [], written: new Set(['s1']), skills: [], ...o })!

describe('reading, generation and knowledge', () => {
  test('a lecture read to its end before and opened again at its first unit', () => {
    const p = of({ readingId: 's1', fallback: 's8', completed: ids, written: new Set(ids), skills: skills('learning', 'new', 'new') })
    // Reading: the unit on screen is the first, with its own length and what comes after it.
    assert.deepEqual(p.reading, { unit: 1, id: 's1', minutes: 3, next: "Unit 2's title", read: 8 })
    // Generation: everything is written. Knowledge: what the answers show, whatever was read.
    assert.deepEqual(p.generation, { written: 8 })
    assert.deepEqual([p.knowledge.skills, p.knowledge.counts.learning, p.knowledge.counts.new, p.knowledge.counts.confirmed], [3, 1, 2, 0])
    assert.equal(p.units, 8)
  })

  test('the three move apart from each other', () => {
    // Under the loop a lesson is written only as far as the student has gone: reading unit 3, two read, three written.
    const loop = of({ readingId: 's3', fallback: 's3', completed: ['s1', 's2'], written: new Set(['s1', 's2', 's3']) })
    assert.deepEqual([loop.reading.unit, loop.reading.read, loop.generation.written], [3, 2, 3])
    // Scrolling back to reread changes where they are reading, and nothing else.
    const back = of({ readingId: 's1', fallback: 's3', completed: ['s1', 's2'], written: new Set(['s1', 's2', 's3']) })
    assert.deepEqual([back.reading.unit, back.reading.read, back.generation.written], [1, 2, 3])
    // A lesson written ahead of its reader (as the page did without the loop) has more written than read.
    const ahead = of({ readingId: 's2', fallback: 's2', completed: ['s1'], written: new Set(['s1', 's2', 's3']) })
    assert.deepEqual([ahead.reading.unit, ahead.reading.read, ahead.generation.written], [2, 1, 3])
    // Reading everything shows nothing about knowing it: with no answer, every skill is still not checked.
    const read = of({ readingId: 's8', fallback: 's8', completed: ids, written: new Set(ids), skills: skills('new', 'new') })
    assert.deepEqual([read.reading.read, read.knowledge.counts.new, read.knowledge.counts.confirmed], [8, 2, 0])
    // And a skill can be confirmed in a lecture the student is only half way through again.
    const known = of({ readingId: 's4', fallback: 's8', completed: ids.slice(0, 3), written: new Set(ids), skills: skills('confirmed', 'learning') })
    assert.deepEqual([known.reading.unit, known.reading.read, known.knowledge.counts.confirmed], [4, 3, 1])
  })

  test('until the page has said where the student is, the furthest unit opened stands in', () => {
    assert.equal(of({ readingId: null, fallback: 's5' }).reading.unit, 5)
    // A place that is no unit of this lesson (an outline that changed) is not believed.
    assert.equal(of({ readingId: 'gone', fallback: 's2' }).reading.unit, 2)
    assert.equal(of({ readingId: null, fallback: null }).reading.unit, 1)
    assert.equal(lessonProgress({ outline: [], readingId: null, fallback: null, completed: [], written: new Set(), skills: [] }), null)
  })

  test('the last unit has nothing after it, and only this lesson’s units are counted', () => {
    const p = of({ readingId: 's8', fallback: 's8', completed: [...ids, 'old-section'], written: new Set([...ids, 'old-section']) })
    assert.deepEqual([p.reading.next, p.reading.read, p.generation.written], [null, 8, 8])
  })
})

describe('how they are said', () => {
  test('skills by state, what is established first and what is untouched last, in the words used everywhere', () => {
    const counts = of({ skills: skills('new', 'learning', 'confirmed', 'new', 'needs_practice', 'review', 'learning') }).knowledge.counts
    assert.deepEqual(knowledgeParts(counts).map((k) => `${k.count} ${k.label}`), ['1 confirmed', '2 learning', '1 review recommended', '1 needs practice', '2 not checked yet'])
    assert.deepEqual(knowledgeParts(of({ skills: skills('new') }).knowledge.counts).map((k) => k.state), ['new'])
    assert.deepEqual(knowledgeParts(of({}).knowledge.counts), [])
  })

  test('a unit’s own line: which one it is, and how long it takes', () => {
    assert.equal(unitLine(3, 8, 5), 'Unit 3 of 8 · About 5 min')
    // A lesson kept without a length for its sections (an old one) says only the place.
    assert.equal(unitLine(3, 8, 0), 'Unit 3 of 8')
    assert.equal(unitLine(3, 8, undefined as never), 'Unit 3 of 8')
  })
})
