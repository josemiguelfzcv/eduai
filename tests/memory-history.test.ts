import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { OutlineSection } from '../app/lib/written-lesson'
import { askedBefore, loadAsked, loadMemories } from '../app/lib/server/adaptive'
import { allById, learningMatches, loadLearning, materialInfos } from '../app/lib/server/learning-data'
import { lectureView } from '../app/lib/server/lessons'
import { INTUITIVE_ASK } from '../app/lib/server/prompts-v2'
import { memoryDb } from './helpers/fakes'

// Read the histories through the real loaders and mastery policy. In particular, neither taking the first page
// nor replacing it with the newest page can pass: early proofs and recent difficulties both affect teaching.

const USER = 'student-one'
const CLOCK = { tz: null, today: '2026-12-03' }
const SCOPE = { courseId: 1, userId: USER, ...CLOCK }
const at = (day: string) => `${day}T15:00:00Z`
type Row = Record<string, unknown>

const skill = (id: number, extra: Row = {}) => ({
  id, user_id: USER, academy_course_id: 1, name: `Skill ${id}`, objective: 'Use it.', facets: ['procedural'],
  status: 'active', merged_into: null, confirmed_at: null, created_at: at('2026-11-01'), ...extra,
})
const event = (id: number, skillId: number, day = '2026-12-02', extra: Row = {}) => ({
  id, user_id: USER, skill_id: skillId, study_session_id: 10, item_id: `q${id}`, created_at: at(day),
  verdict: 'correct', attempt_mode: 'independent', difficulty: 2, facet: 'procedural', grader: 'rule',
  double_graded: null, needs_review: false, hints_used: 0, explained_before: false, teaching_round: 0,
  error_tag: null, answer: `answer ${id}`, solution: null, ...extra,
})
const source = (id: number, skillId: number, extra: Row = {}) => ({
  id, user_id: USER, skill_id: skillId, material_id: 11, lesson_id: null, locator: { pages: [1] },
  quote: null, origin: 'extracted', ...extra,
})
const material = (id: number, extra: Row = {}) => ({
  id, user_id: USER, title: `Lecture ${id}`, kind: 'pdf', academy_course_id: 1, status: 'mapped', policy: 'study',
  failure: null, created_at: at('2026-11-01'), role: 'lecture', sequence: id, lecture_date: null, ...extra,
})

describe('complete learning histories', () => {
  test('more than 5,000 answers retain old merged proofs and the newest difficulty', async () => {
    const oldProof = event(1, 2, '2026-11-01')
    const practice = Array.from({ length: 5002 }, (_, i) => event(i + 2, 1, '2026-11-02', { attempt_mode: 'assisted' }))
    const recentProof = event(5004, 1, '2026-12-02')
    const newestError = event(5005, 1, '2026-12-03', { verdict: 'incorrect' })
    const hidden = event(6000, 3, '2026-12-03', { verdict: 'incorrect' })
    const { db } = memoryDb({
      skills: [skill(1), skill(2, { status: 'merged', merged_into: 1 }), skill(3, { status: 'hidden' })],
      materials: [material(11)],
      skill_sources: [source(1, 2), source(2, 1)],
      session_events: [newestError, ...practice.reverse(), oldProof, hidden, recentProof],
    })
    const history = await loadLearning(db, SCOPE)
    assert.equal(history.events.length, 5006)
    assert.equal(new Set(history.events.map((e) => e.id)).size, 5006)
    assert.equal(history.answers.find((a) => a.eventId === 1)?.skillId, 1, 'the old proof follows the merge')
    const state = history.states.get(1)!
    assert.equal(state.answers, 5005)
    assert.equal(state.proofs, 2)
    assert.deepEqual(state.proofDays, ['2026-11-01', '2026-12-02'])
    assert.equal(state.confirmedOn, '2026-12-02', 'a newest-only history would lose the first proof')
    assert.equal(state.lastVerdict, 'incorrect', 'an oldest-only history would lose the new difficulty')
    assert.equal(state.state, 'needs_practice')
    assert.deepEqual([...history.states.keys()], [1], 'hidden and merged skills do not become active mastery entries')
    assert.deepEqual(materialInfos(history)[0].skillIds, [1], 'a merged source still teaches its destination')
  })

  test('another course cannot crowd out this course, and every page stays with its owner', async () => {
    const elsewhere = Array.from({ length: 5100 }, (_, i) => event(i + 1, 9, '2026-11-01'))
    const { db } = memoryDb({
      skills: [skill(1), skill(9, { academy_course_id: 2 }), skill(1, { user_id: 'student-two', name: 'Private skill' })],
      materials: [material(11), material(21, { academy_course_id: 2 }), material(31, { user_id: 'student-two' })],
      skill_sources: [source(1, 1), source(2, 9, { material_id: 21 }), source(3, 1, { user_id: 'student-two', quote: 'Private source' })],
      session_events: [...elsewhere, event(5101, 1), event(5102, 1, '2026-12-03'), event(5103, 1, '2026-12-03', { user_id: 'student-two', verdict: 'incorrect' })],
    })
    const history = await loadLearning(db, SCOPE)
    assert.deepEqual([...history.skills.keys()], [1])
    assert.equal(history.skills.get(1)?.name, 'Skill 1')
    assert.deepEqual(history.events.map((e) => e.id), [5101, 5102])
    assert.deepEqual(history.sources.map((s) => s.id), [1])
    assert.deepEqual(history.materials.map((m) => m.id), [11])
    assert.equal(history.states.get(1)?.state, 'confirmed')
  })

  test('equal timestamps across page boundaries are complete and consistently ordered by row ID', async () => {
    const rows = Array.from({ length: 503 }, (_, i) => event(i + 1, 1, '2026-12-02', {
      attempt_mode: 'assisted', verdict: i === 502 ? 'incorrect' : 'correct',
    }))
    const { db } = memoryDb({ skills: [skill(1)], session_events: rows.reverse() })
    const history = await loadLearning(db, SCOPE)
    assert.deepEqual(history.events.map((e) => e.id), Array.from({ length: 503 }, (_, i) => i + 1))
    assert.equal(history.states.get(1)?.answers, 503)
    assert.equal(history.states.get(1)?.state, 'needs_practice')
    assert.equal(history.answers.at(-1)?.eventId, 503)
  })

  test('skills and sources beyond one response remain available, even with a lower server cap', async () => {
    const skills = Array.from({ length: 505 }, (_, i) => skill(i + 1))
    const sources = Array.from({ length: 705 }, (_, i) => source(i + 1, i < 704 ? 1 : 505))
    const { db } = memoryDb({
      skills: skills.reverse(), skill_sources: sources.reverse(), materials: [material(11)],
      session_events: [event(1, 505), event(2, 505, '2026-12-03')],
    }, { maxRows: 137 })
    const history = await loadLearning(db, SCOPE)
    assert.equal(history.skills.size, 505)
    assert.equal(history.sources.length, 705)
    assert.equal(history.sources.at(-1)?.id, 705)
    assert.equal(history.states.get(505)?.state, 'confirmed')
    assert.deepEqual(materialInfos(history)[0].skillIds, [1, 505])
  })

  test('a failed or nonadvancing page never masquerades as a complete history', async () => {
    await assert.rejects(allById(async (cursor) => cursor === null
      ? { data: [{ id: 1 }], error: null }
      : { data: null, error: { message: 'History unavailable' } }), /History unavailable/)
    await assert.rejects(allById(async () => ({ data: [{ id: 1 }], error: null })), /cursor did not advance/)
  })
})

const outline: OutlineSection[] = ['s1', 's2', 's3'].map((id, i) => ({
  id, title: `Unit ${i + 1}`, goal: '', kind: 'concept', skillIds: [i + 1], pages: [1], minutes: 5,
}))
const question = (id: number, sectionId: string, extra: Row = {}) => ({
  id, user_id: USER, material_id: 11, role: 'student', content: `Question ${id}`,
  context: { sectionId }, created_at: at('2026-12-02'), ...extra,
})

describe('the latest questions relevant to a unit', () => {
  test('questions after the old 200 limit are read, without later units erasing earlier ones', async () => {
    const questions = Array.from({ length: 740 }, (_, i) => question(i + 1, i < 220 ? 's1' : i < 440 ? 's2' : 's3'))
    const { db } = memoryDb({ lesson_messages: [
      ...questions.reverse(), question(741, 's1', { user_id: 'student-two' }),
      question(742, 's1', { material_id: 12 }), question(743, 's1', { role: 'lyceo' }),
    ] }, { maxRows: 137 })
    const messages = await loadAsked(db, USER, 11)
    assert.equal(messages.length, 740)
    assert.equal(new Set(messages.map((m) => m.id)).size, 740)
    assert.deepEqual(askedBefore(messages, outline, 's1').map((q) => q.text), ['Question 218', 'Question 219', 'Question 220'])
    assert.deepEqual(askedBefore(messages, outline, 's2').map((q) => q.text), ['Question 438', 'Question 439', 'Question 440'])
    assert.deepEqual(askedBefore(messages, outline, 's3').map((q) => q.text), ['Question 738', 'Question 739', 'Question 740'])
  })

  test('chronology precedes row ID, and earlier or unknown context and intuitive requests keep their meaning', async () => {
    const { db } = memoryDb({ lesson_messages: [
      question(10, 's3'),
      question(11, 's2', { created_at: at('2026-11-01') }),
      question(9, 's1'),
      question(12, 'removed-section', { content: INTUITIVE_ASK, context: { sectionId: 'removed-section', quote: 'Explain this passage' } }),
      question(13, 's2', { context: null }),
      question(14, 's2', { content: '   ' }),
    ] })
    const messages = await loadAsked(db, USER, 11)
    assert.deepEqual(messages.map((m) => m.id), [11, 9, 10, 12, 13, 14])
    assert.deepEqual(askedBefore(messages, outline, 's2'), [
      { section: 'Unit 1', text: 'Question 9' },
      { section: null, text: 'Explain this passage', intuitive: true },
      { section: null, text: 'Question 13' },
    ])
  })
})

describe('reuse only within the same learning scope', () => {
  const rows = () => ({ skills: [skill(1)], materials: [material(11)], skill_sources: [source(1, 1)], session_events: [event(1, 1)] })

  test('only the original object from the same client, explicit owner, course, and clock matches', async () => {
    const { db } = memoryDb(rows())
    const history = await loadLearning(db, SCOPE)
    assert.equal(learningMatches(history, db, SCOPE), true)
    assert.equal(learningMatches({ ...history }, db, SCOPE), false)
    assert.equal(learningMatches(history, memoryDb(rows()).db, SCOPE), false)
    assert.equal(learningMatches(history, db, { ...SCOPE, userId: 'student-two' }), false)
    assert.equal(learningMatches(history, db, { ...SCOPE, courseId: 2 }), false)
    assert.equal(learningMatches(history, db, { ...SCOPE, today: '2026-12-04' }), false)
    assert.equal(learningMatches(history, db, { ...SCOPE, tz: 'America/New_York' }), false)
    const rlsOnly = await loadLearning(db, { courseId: 1, ...CLOCK })
    assert.equal(learningMatches(rlsOnly, db, SCOPE), false, 'an implicit RLS owner is not proof of the supplied user')
  })

  test('a supplied matching read saves duplicate history queries; an ordinary new call still reads new answers', async () => {
    const fake = memoryDb(rows())
    const db = fake.db as SupabaseClient
    const history = await loadLearning(db, SCOPE)
    const reads: string[] = []
    const from = db.from.bind(db)
    db.from = ((table: string) => { reads.push(table); return from(table) }) as SupabaseClient['from']
    const memories = await loadMemories(db, USER, { id: 11, academy_course_id: 1 }, CLOCK, { plans: false, learning: history })
    assert.equal(memories.student.answers, 1)
    assert.equal(reads.filter((t) => ['skills', 'skill_sources', 'session_events', 'study_sessions'].includes(t)).length, 0)
    fake.tables.session_events.push(event(2, 1, '2026-12-03', { verdict: 'incorrect' }))
    const fresh = await loadMemories(db, USER, { id: 11, academy_course_id: 1 }, CLOCK, { plans: false })
    assert.equal(fresh.student.answers, 2)
    assert.equal(fresh.student.skills[0].state, 'needs_practice')
    assert.ok(reads.includes('session_events'))
  })

  test('passing another owner’s history falls back to an explicitly scoped read', async () => {
    const { db } = memoryDb({
      ...rows(),
      skills: [skill(1), skill(2, { user_id: 'student-two' })],
      session_events: [event(1, 1), event(2, 2, '2026-12-02', { user_id: 'student-two', verdict: 'incorrect' })],
    })
    const theirs = await loadLearning(db, { ...SCOPE, userId: 'student-two' })
    const mine = await loadMemories(db, USER, { id: 11, academy_course_id: 1 }, CLOCK, { plans: false, learning: theirs })
    assert.deepEqual(mine.student.skills.map((s) => s.skillId), [1])
    assert.equal(mine.student.answers, 1)
    assert.equal(mine.student.skills[0].state, 'learning')
  })
})

describe('the public lecture view', () => {
  test('shows the newest 200 messages chronologically, with row IDs breaking timestamp ties and owner isolation', async () => {
    const sameTime = Array.from({ length: 250 }, (_, i) => question(i + 100, 's1', { role: i % 2 ? 'student' : 'lyceo' }))
    const { db } = memoryDb({
      materials: [material(11)],
      academy_courses: [{ id: 1, user_id: USER, name: 'Course' }],
      lesson_messages: [
        ...sameTime.reverse(),
        question(5, 's1', { created_at: at('2026-12-03') }),
        question(1000, 's1', { created_at: at('2026-11-01') }),
        question(2000, 's1', { user_id: 'student-two', created_at: at('2026-12-03') }),
        question(2001, 's1', { material_id: 12, created_at: at('2026-12-03') }),
      ],
    })
    const view = await lectureView(db, USER, 11, CLOCK)
    assert.equal(view.messages.length, 200)
    assert.deepEqual(view.messages.map((m) => m.id), [...Array.from({ length: 199 }, (_, i) => i + 151), 5])
    assert.deepEqual(new Set(view.messages.map((m) => m.role)), new Set(['student', 'lyceo']))
    assert.equal('learning' in view, false, 'raw learning evidence is not part of the public object')
  })

  test('uses the explicit owner for skill evidence and never serializes private answers in the view', async () => {
    const { db } = memoryDb({
      materials: [material(11)], academy_courses: [{ id: 1, user_id: USER, name: 'Course' }],
      skills: [skill(1)], skill_sources: [source(1, 1)],
      session_events: [
        event(1, 1, '2026-12-02', { answer: 'PRIVATE_EVIDENCE' }),
        event(2, 1, '2026-12-03'),
        event(3, 1, '2026-12-03', { user_id: 'student-two', verdict: 'incorrect' }),
      ],
    })
    const view = await lectureView(db, USER, 11, CLOCK)
    assert.equal(view.skills[0].state, 'confirmed')
    assert.equal(JSON.stringify(view).includes('PRIVATE_EVIDENCE'), false)
    assert.equal('learning' in view, false)
  })
})
