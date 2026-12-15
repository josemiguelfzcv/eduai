import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { lectureView } from '../app/lib/server/lessons'
import { sourcesForUnit, unitCheckRequest, type UnitCheckContext } from '../app/lib/server/unit-check'
import type { SourceRow } from '../app/lib/server/learning-data'
import { CLOCK, student } from '../bench/adaptive/cohort'
import { COURSE_ID, TARGET } from '../bench/adaptive/course'
import { dryRun } from '../bench/adaptive/harness'
import { rowsOf } from '../bench/adaptive/rows'
import { memoryDb } from './helpers/fakes'

// A request for the Quick Check of one unit of a lesson (LYCEO_LOOP), against a database in memory: what may be
// checked, and that a unit's check is written once however often it is asked for. No model is involved: the request
// only decides between the session the unit already has and the skills to write questions about.
//
// The lesson is the cohort's: s1 and s2 teach no skill, s3 teaches skills 1 and 2, s4 skill 3, s5 skill 4.

process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

afterEach(() => {
  delete process.env.LYCEO_LOOP
})

type Tables = Record<string, Record<string, unknown>[]>
const NOW = Date.parse('2026-12-02T14:30:00Z')
const WRITTEN = '2026-12-02T14:00:00Z'

/** A student whose lesson has its first three sections written. */
const seed = async () => {
  const s = student('S0')
  const d = await dryRun(s, { figures: false })
  const rows = rowsOf(s)
  rows.material_lessons.push({ id: 107, user_id: s.userId, material_id: TARGET.id, outline: d.lesson.outline, plan: d.lesson.plan, current_section: 's3', completed_sections: [], position: null, opened_at: '2026-12-02T13:55:00Z', depth: 'medium' })
  rows.lesson_sections = ['s1', 's2', 's3'].map((id) => ({ lesson_id: 107, section_id: id, user_id: s.userId, content: `Section ${id}, already written.`, status: 'complete', attempts: 1, problems: [], depth: 'medium', created_at: WRITTEN }))
  const { db, tables } = memoryDb(rows)
  const course = {
    materialIds: new Set(tables.materials.filter((m) => m.academy_course_id === COURSE_ID).map((m) => Number(m.id))),
    active: new Set(tables.skills.filter((k) => k.status === 'active').map((k) => Number(k.id))),
  }
  const ask = (unit: unknown, userId = s.userId) => unitCheckRequest(db, userId, COURSE_ID, course, unit, NOW)
  return { s, db, tables: tables as Tables, ask }
}
const session = (userId: string, o: { id: number; skills: number[]; questions: number; startedAt: string; status?: string }) => ({
  id: o.id, user_id: userId, academy_course_id: COURSE_ID, mode: 'quick_check', status: o.status ?? 'active', skill_ids: o.skills,
  items: Array.from({ length: o.questions }, (_, i) => ({ id: `q${i + 1}`, type: 'question', skill_id: o.skills[i % o.skills.length] })),
  active_seconds: 0, started_at: o.startedAt, last_active_at: o.startedAt, ended_at: null, summary: null,
})
const refused = (status: number, message: RegExp) => (e: { status: number; message: string }) => e.status === status && message.test(e.message)
const S3 = { materialId: TARGET.id, sectionId: 's3' }

describe('a request for a unit’s Quick Check', () => {
  test('asks about what the unit taught, and about nothing else of the course', async () => {
    const { ask, tables } = await seed()
    process.env.LYCEO_LOOP = 'on'
    const result = await ask({ ...S3, content: 'Client-injected teaching', skillIds: [999], goal: 'A different objective' })
    assert.ok('context' in result)
    assert.deepEqual(result.skillIds, [1, 2])
    assert.deepEqual(result.context.skillIds, [1, 2])
    assert.equal(result.context.materialId, TARGET.id)
    assert.equal(result.context.sectionId, 's3')
    assert.equal(result.context.content, 'Section s3, already written.')
    assert.notEqual(result.context.goal, 'A different objective')
    // Deciding writes nothing: the session is started by the route, with exactly these skills.
    assert.equal(tables.study_sessions.length, 0)
  })

  test('is written once: a double click, a reload or a retry opens the one the unit has', async () => {
    const { s, db, tables, ask } = await seed()
    process.env.LYCEO_LOOP = 'on'
    // The first request started it. While its questions are being written a second one waits instead of paying again.
    tables.study_sessions.push(session(s.userId, { id: 900, skills: [1, 2], questions: 0, startedAt: new Date(NOW - 5_000).toISOString() }))
    await assert.rejects(ask(S3), refused(409, /still writing this Quick Check/))
    assert.deepEqual((await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)).loop?.checks, {})
    // Written: every later request gets the same session, unfinished and then finished.
    Object.assign(tables.study_sessions[0], session(s.userId, { id: 900, skills: [1, 2], questions: 2, startedAt: new Date(NOW - 5_000).toISOString() }))
    assert.deepEqual(await ask(S3), { sessionId: 900, done: false })
    assert.deepEqual((await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)).loop?.checks, { s3: { status: 'active', sessionId: 900 } })
    Object.assign(tables.study_sessions[0], { status: 'completed', ended_at: new Date(NOW - 1_000).toISOString() })
    assert.deepEqual(await ask(S3), { sessionId: 900, done: true })
    assert.deepEqual((await lectureView(db, s.userId, TARGET.id, CLOCK, NOW)).loop?.checks, { s3: { status: 'done', sessionId: 900 } })
    assert.equal(tables.study_sessions.length, 1)
  })

  test('a Quick Check from elsewhere does not stand in for it: other skills, or from before the unit was written', async () => {
    const { s, tables, ask } = await seed()
    process.env.LYCEO_LOOP = 'on'
    tables.study_sessions.push(
      session(s.userId, { id: 901, skills: [1, 2, 3, 4], questions: 4, startedAt: new Date(NOW - 60_000).toISOString(), status: 'completed' }),
      session(s.userId, { id: 902, skills: [1, 2], questions: 2, startedAt: '2026-11-20T15:00:00Z', status: 'completed' }),
    )
    const result = await ask(S3)
    assert.ok('context' in result)
    assert.deepEqual(result.skillIds, [1, 2])
  })

  test('only a written unit that teaches something can be checked, and only in the student’s own lesson', async () => {
    const { tables, ask } = await seed()
    process.env.LYCEO_LOOP = 'on'
    // An introduction has no objective to check: no question is ever written for it.
    await assert.rejects(ask({ materialId: TARGET.id, sectionId: 's1' }), refused(409, /nothing to check/))
    await assert.rejects(ask({ materialId: TARGET.id, sectionId: 's4' }), refused(409, /Read this part of the lesson first/))
    await assert.rejects(ask({ materialId: TARGET.id, sectionId: 's9' }), refused(404, /not in this lesson/))
    await assert.rejects(ask({ materialId: 999, sectionId: 's3' }), refused(404, /not in this course/))
    await assert.rejects(ask(S3, '00000000-0000-4000-8000-000000000999'), refused(404, /not in this lesson/))
    for (const bad of [null, 'x', {}, { materialId: 'x', sectionId: 's3' }, { materialId: TARGET.id, sectionId: 'S3; drop' }]) await assert.rejects(ask(bad), refused(400, /which part/))
    assert.equal(tables.study_sessions.length, 0)
  })

  test('with LYCEO_LOOP off there is no such thing', async () => {
    const { ask } = await seed()
    for (const value of [undefined, 'off', 'yes']) {
      if (value) process.env.LYCEO_LOOP = value
      else delete process.env.LYCEO_LOOP
      await assert.rejects(ask(S3), refused(404, /not turned on/))
    }
  })

  test('a section with no saved teaching cannot generate an ungrounded check', async () => {
    const { tables, ask } = await seed()
    process.env.LYCEO_LOOP = 'on'
    tables.lesson_sections.find((s) => s.section_id === 's3')!.content = ''
    await assert.rejects(ask(S3), refused(409, /needs to be written/))
    assert.equal(tables.study_sessions.length, 0)
  })

  test('a shared skill draws only on the current unit’s material and pages', () => {
    const source = (id: number, skill: number, material: number, pages: number[]): SourceRow => ({
      id, skill_id: skill, material_id: material, lesson_id: null, locator: { pages }, quote: null, origin: 'extracted',
    })
    const sources = [source(1, 1, 7, [2, 3]), source(2, 1, 8, [3]), source(3, 2, 7, [3]), source(4, 1, 7, [9])]
    const unit: UnitCheckContext = { materialId: 7, sectionId: 's2', title: 'Conditional probability', goal: 'Explain the condition', skillIds: [1], pages: [3], content: 'Restrict the sample space to the condition.' }
    assert.deepEqual(sourcesForUnit(sources, unit).map((s) => [s.id, s.locator.pages]), [[1, [3]]])
    assert.deepEqual(sources[0].locator.pages, [2, 3], 'the shared course sources stay unchanged')
  })
})
