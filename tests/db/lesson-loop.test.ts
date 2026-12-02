// The learning loop (LYCEO_LOOP) against the real schema: what it reads exists and is the student's own, the session
// a unit's Quick Check is started with is found again as that unit's, and an answer is kept as independent evidence
// by the time the function that records it returns. No migration is involved: these are the tables as they are.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { checkedSkillIds, unitCheckOf, unitCheckStart } from '../../app/lib/lesson-loop'
import { as, createTestDb, makeUser, skipReason, type TestDb } from './harness'

let db: TestDb
let a: string
let b: string
let course: number
let skills: number[]
let lesson: number
let records: typeof import('../../app/lib/server/records')
let trusted: typeof import('../../app/lib/server/trusted-db')
let loop: typeof import('../../app/lib/server/lesson-loop')

const student = (sub: string) => ({ role: 'authenticated' as const, sub })
const OUTLINE = (ids: number[]) => [
  { id: 's1', title: 'Opening', skillIds: [] },
  { id: 's2', title: 'Variance', skillIds: ids },
]

describe('the learning loop against the staging schema', { skip: skipReason }, () => {
  before(async () => {
    db = await createTestDb()
    process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
    process.env.LYCEO_USAGE_LOG = 'off'
    records = await import('../../app/lib/server/records')
    trusted = await import('../../app/lib/server/trusted-db')
    loop = await import('../../app/lib/server/lesson-loop')
    a = await makeUser(db, 'loop-a@test.lyceo')
    b = await makeUser(db, 'loop-b@test.lyceo')
    const [c] = await as(db, student(a), (tx) => tx`insert into public.academy_courses (name) values ('Stat 161') returning id`)
    course = Number(c.id)
    const made = await as(db, student(a), (tx) => tx`insert into public.skills (academy_course_id, name) values (${course}, 'Variance'), (${course}, 'Standard deviation') returning id`)
    skills = made.map((r) => Number(r.id))
    const [m] = await as(db, student(a), (tx) => tx`insert into public.materials (kind, title, academy_course_id) values ('pdf', 'Lecture 4', ${course}) returning id`)
    const [l] = await as(db, student(a), (tx) => tx`insert into public.material_lessons (material_id, outline) values (${m.id}, ${tx.json(OUTLINE(skills) as never)}) returning id`)
    lesson = Number(l.id)
    await as(db, student(a), (tx) => tx`insert into public.lesson_sections (lesson_id, section_id, content) values (${lesson}, 's1', 'An opening.'), (${lesson}, 's2', 'Variance is the mean squared distance from the mean.')`)
  })
  after(async () => {
    await trusted?.closeTrustedDb()
    delete process.env.LYCEO_SERVER_DATABASE_URL
    await db?.close()
  })

  /** What the loop reads for a student, with the very columns the app asks for. */
  const seen = async (who: string) => {
    const sessions = await as(db, student(who), (tx) => tx.unsafe(`select ${loop.CHECK_SESSION_COLUMNS} from public.study_sessions where mode = 'quick_check' and academy_course_id = ${course} order by started_at desc limit 80`))
    const sections = await as(db, student(who), (tx) => tx.unsafe(`select ${loop.SECTION_TIME_COLUMNS} from public.lesson_sections where lesson_id = ${lesson}`))
    return {
      sessions: sessions.map((r) => loop.toCheckSession(r as never)),
      writtenAt: new Map(sections.map((r) => [String(r.section_id), (r.created_at as Date).toISOString()])),
    }
  }

  test('what it reads exists, is the student’s own to read, and is nobody else’s', async () => {
    const mine = await seen(a)
    assert.deepEqual(mine.sessions, [])
    assert.deepEqual([...mine.writtenAt.keys()].sort(), ['s1', 's2'])
    assert.ok([...mine.writtenAt.values()].every((at) => Number.isFinite(Date.parse(at))))
    const theirs = await seen(b)
    assert.deepEqual([theirs.sessions, theirs.writtenAt.size], [[], 0])
  })

  test('a unit’s Quick Check is found again as that unit’s, and its answer is independent evidence once recorded', async () => {
    const unit = checkedSkillIds({ skillIds: skills })
    const now = () => Date.now()
    const where = async () => {
      const { sessions, writtenAt } = await seen(a)
      return { check: unitCheckOf(sessions, unit, writtenAt.get('s2') ?? null, now()), start: unitCheckStart(sessions, unit, writtenAt.get('s2') ?? null, now()) }
    }
    assert.deepEqual(await where(), { check: null, start: { kind: 'write' } })

    // Started with exactly the unit's skills, as the route does. While its questions are being written a second
    // request waits; nothing is the unit's check yet.
    const session = await records.startSession(a, course, 'quick_check', unit, 'v1')
    assert.deepEqual(await where(), { check: null, start: { kind: 'wait' } })
    await records.addItems(a, session, [
      { id: 'q1', type: 'question', skillId: skills[0], difficulty: 2, facet: 'procedural', prompt: 'Var(X) for a Bernoulli(0.3)?', format: 'number', key: { accepted: ['0.21'], solution: '0.3 × 0.7' } },
      { id: 'q2', type: 'question', skillId: skills[1], difficulty: 2, facet: 'procedural', prompt: 'SD(X) for a Bernoulli(0.5)?', format: 'number', key: { accepted: ['0.5'], solution: 'sqrt(0.25)' } },
    ])
    assert.deepEqual(await where(), { check: { status: 'active', sessionId: session }, start: { kind: 'reuse', sessionId: session, done: false } })

    // A new question, no hint, no explanation of the skill in the session: the database itself calls it independent,
    // and the row is there as soon as the function that records it has returned.
    const event = await records.recordAttempt(a, session, 'q1', { answer: '0.21', verdict: 'correct', source: 'quick_check', grader: 'rule', graderVersion: 'grade-v2.0/rules' })
    const [kept] = await db.admin`select skill_id, verdict, attempt_mode, source from public.session_events where id = ${event}`
    assert.deepEqual({ ...kept, skill_id: Number(kept.skill_id) }, { skill_id: skills[0], verdict: 'correct', attempt_mode: 'independent', source: 'quick_check' })
    // The skill whose question was left unanswered has no row at all: nothing is recorded for or against it.
    const [{ n }] = await db.admin`select count(*)::int as n from public.session_events where skill_id = ${skills[1]}`
    assert.equal(n, 0)

    await records.finishSession(a, session, 'completed', { finished: true }, 90)
    assert.deepEqual(await where(), { check: { status: 'done', sessionId: session }, start: { kind: 'reuse', sessionId: session, done: true } })
    // The other student sees none of it.
    assert.deepEqual((await seen(b)).sessions, [])
  })

  test('a Quick Check on other skills, or one taken before the unit was written, is not the unit’s', async () => {
    const [m] = await as(db, student(a), (tx) => tx`insert into public.materials (kind, title, academy_course_id) values ('pdf', 'Lecture 5', ${course}) returning id`)
    const [l] = await as(db, student(a), (tx) => tx`insert into public.material_lessons (material_id, outline) values (${m.id}, ${tx.json(OUTLINE([skills[1]]) as never)}) returning id`)
    // A session on the unit's one skill, from before the unit exists; and one on both skills, after it.
    const early = await records.startSession(a, course, 'quick_check', [skills[1]], 'v1')
    await as(db, student(a), (tx) => tx`insert into public.lesson_sections (lesson_id, section_id, content) values (${l.id}, 's2', 'Standard deviation is the root of the variance.')`)
    const sessions = (await as(db, student(a), (tx) => tx.unsafe(`select ${loop.CHECK_SESSION_COLUMNS} from public.study_sessions where mode = 'quick_check' and academy_course_id = ${course}`))).map((r) => loop.toCheckSession(r as never))
    const [row] = await as(db, student(a), (tx) => tx.unsafe(`select ${loop.SECTION_TIME_COLUMNS} from public.lesson_sections where lesson_id = ${l.id}`))
    const written = (row.created_at as Date).toISOString()
    assert.ok(sessions.some((x) => x.id === early))
    // Put a minute before the unit was written, as a Quick Check taken earlier in the course would be.
    await db.admin`update public.study_sessions set started_at = ${new Date(Date.parse(written) - 60_000)} where id = ${early}`
    const again = (await as(db, student(a), (tx) => tx.unsafe(`select ${loop.CHECK_SESSION_COLUMNS} from public.study_sessions where mode = 'quick_check' and academy_course_id = ${course}`))).map((r) => loop.toCheckSession(r as never))
    assert.deepEqual(unitCheckStart(again, [skills[1]], written, Date.now()), { kind: 'write' })
    assert.equal(unitCheckOf(again, [skills[1]], written, Date.now()), null)
  })
})
