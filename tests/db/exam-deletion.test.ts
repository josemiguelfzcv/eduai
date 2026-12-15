import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { User } from '@supabase/supabase-js'
import { DELETE } from '../../app/api/exam-practice/[id]/route'
import { initialPractice, type Evidence } from '../../app/lib/exam-practice'
import { deleteExam } from '../../app/lib/server/exam-store'
import { loadLearning } from '../../app/lib/server/learning-data'
import { closeTrustedDb } from '../../app/lib/server/trusted-db'
import { memoryDb } from '../helpers/fakes'
import { as, createTestDb, errorCode, makeUser, skipReason, type TestDb } from './harness'

const response = (over: Partial<Evidence> = {}): Evidence => ({
  kind: 'response', questionId: randomUUID(), skill: 0, facet: 'conceptual', phase: 'topic', level: 'exam',
  prompt: 'Explain statistical parity.', assisted: false, answer: 'Equal selection rates across groups.',
  verdict: 'correct', feedback: 'The rates and groups are identified.',
  grading: { grader: 'rule', graderVersion: 'test-v1', ambiguity: 'none', needsReview: false, doubleGraded: null },
  at: '2026-11-17T12:00:00.000Z', ...over,
})

const document = (history: Evidence[]) => ({
  ...initialPractice('lectures-1-3', {
    profile: 'Explain the condition.', basis: 'lecture', sources: ['Lecture 3'],
    skills: [{ name: 'Statistical parity', topic: 'Fairness', context: 'Compare selection rates.', source: 'Lecture 3', quote: 'Equal rates.' }],
  }),
  approved: true, key: null, history,
})

function auth(student: string) {
  const user: User = { id: student, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-11-01T12:00:00Z' }
  return { user, db: memoryDb({}).db }
}

async function fixture(db: TestDb) {
  const student = await makeUser(db, `${randomUUID()}@example.test`)
  const [course] = await db.admin`insert into public.academy_courses(user_id,name) values(${student},'Responsible AI') returning id`
  return { student, course: Number(course.id) }
}

async function makeExam(db: TestDb, student: string, course: number, kind = 'exam', completed = true) {
  const [exam] = await db.admin`insert into public.deadlines(user_id,course_id,title,kind,due_on,completed_at)
    values(${student},${course},'Final exam',${kind},'2026-11-20',${completed ? new Date('2026-11-20T12:00:00Z') : null}) returning id`
  return Number(exam.id)
}

async function saveExam(db: TestDb, student: string, exam: number, course: number, history = [response()]) {
  const ticket = randomUUID()
  const claimed = await db.server`select * from private.exam_practice_step(${student},${exam},${course},'claim',0,${ticket},null)`
  assert.equal(claimed.length, 1)
  const [saved] = await db.server`select * from private.exam_practice_step(${student},${exam},${course},'save',0,${ticket},${db.server.json(document(history))})`
  return Number(saved.document.blueprint.skills[0].knowledgeSkillId)
}

async function records(db: TestDb, exam: number) {
  const [row] = await db.admin`
    select (select count(*)::int from public.deadlines where id=${exam}) as deadline,
      (select count(*)::int from private.exam_practice where deadline_id=${exam}) as practice,
      (select count(*)::int from private.exam_pdf_checkpoints where exam_id=${exam}) as pdf,
      (select count(*)::int from private.exam_learning_sessions where deadline_id=${exam}) as sessions,
      (select count(*)::int from private.exam_learning_skills where deadline_id=${exam}) as skills,
      (select count(*)::int from private.exam_learning_observations where deadline_id=${exam}) as observations,
      (select count(*)::int from public.session_events where item->'exam'->>'id'=${String(exam)}) as events`
  return row
}

async function learning(db: TestDb, student: string, course: number) {
  const [skills, sessions, events] = await as(db, { role: 'authenticated', sub: student }, async tx => Promise.all([
    tx`select to_jsonb(s) as row from public.skills s`,
    tx`select to_jsonb(s) as row from public.study_sessions s order by last_active_at desc`,
    tx`select to_jsonb(e) || jsonb_build_object('observed_assistance', e.item->'exam'->'assisted',
      'repeated_question', e.item->'exam'->'repeated') as row from public.session_events e`,
  ]))
  const { db: reader } = memoryDb({
    skills: skills.map(s => s.row), study_sessions: sessions.map(s => s.row),
    session_events: events.map(e => e.row), skill_sources: [], materials: [],
  })
  return loadLearning(reader, { userId: student, courseId: course, tz: 'UTC', today: '2026-11-19' })
}

test('exam deletion removes only the selected exam and its learning evidence', { skip: skipReason }, async t => {
  const db = await createTestDb()
  const oldUrl = process.env.LYCEO_SERVER_DATABASE_URL
  process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
  try {
    await t.test('a completed test exam loses its proof, while lectures, course skills, other exams and study answers survive', async () => {
      const f = await fixture(db)
      const other = await fixture(db)
      const doomed = await makeExam(db, f.student, f.course)
      const kept = await makeExam(db, f.student, f.course)
      const foreign = await makeExam(db, other.student, other.course)
      const canonical = await saveExam(db, f.student, doomed, f.course, [response(), response({ at: '2026-11-18T12:00:00Z' })])
      assert.equal(await saveExam(db, f.student, kept, f.course, [response({ assisted: true })]), canonical)
      await saveExam(db, other.student, foreign, other.course)

      const [material] = await db.admin`insert into public.materials(user_id,academy_course_id,kind,title)
        values(${f.student},${f.course},'pdf','Lecture slides') returning id`
      const [lecture] = await db.admin`insert into public.courses(user_id,academy_course_id,material_id,title)
        values(${f.student},${f.course},${material.id},'Fairness lecture') returning id`
      const [source] = await db.admin`insert into public.skill_sources(user_id,skill_id,material_id,origin)
        values(${f.student},${canonical},${material.id},'student') returning id`
      const [note] = await db.admin`insert into public.notes(id,user_id,course_id,material_id,topic,class_date)
        values(${randomUUID()},${f.student},${f.course},${material.id},'Lecture notes','2026-11-17') returning id`
      await db.admin`insert into private.exam_pdf_checkpoints(student_id,course_id,exam_id,source_key,reader_version,first_page,result)
        values(${f.student},${f.course},${doomed},${'e/' + doomed + '/' + 'a'.repeat(64)},1,1,'{"text":"Exam PDF"}')`
      await db.admin`insert into private.exam_pdf_checkpoints(student_id,course_id,material_id,source_key,reader_version,first_page,result)
        values(${f.student},${f.course},${material.id},${'m/' + material.id},1,1,'{"text":"Course PDF"}')`
      const [study] = await db.admin`insert into public.study_sessions(user_id,academy_course_id,mode,status,skill_ids)
        values(${f.student},${f.course},'quick_check','completed',${[canonical]}) returning id`
      const [genuine] = await db.admin`insert into public.session_events(user_id,skill_id,study_session_id,item_id,source,
        answer,question,verdict,correct,attempt_mode,novel,difficulty,facet,grader,grader_version,needs_review,created_at)
        values(${f.student},${canonical},${study.id},'genuine-study','quick_check','Equal selection rates.','Explain parity.',
          'correct',true,'independent',true,3,'conceptual','rule','test-v1',false,'2026-11-19T12:00:00Z') returning id`

      const before = await learning(db, f.student, f.course)
      assert.equal(before.states.get(canonical)?.proofs, 3)
      assert.equal(before.states.get(canonical)?.state, 'confirmed')
      const projected = await db.admin`select study_session_id from private.exam_learning_sessions where deadline_id=${doomed}`
      const keptBefore = await records(db, kept)
      const foreignBefore = await records(db, foreign)
      await deleteExam(auth(f.student), String(doomed))

      assert.deepEqual(await records(db, doomed), { deadline: 0, practice: 0, pdf: 0, sessions: 0, skills: 0, observations: 0, events: 0 })
      assert.equal((await db.admin`select * from public.study_sessions where id=${projected[0].study_session_id}`).length, 0)
      assert.deepEqual(await records(db, kept), keptBefore)
      assert.deepEqual(await records(db, foreign), foreignBefore)
      for (const [table, id] of [
        ['public.academy_courses', f.course], ['public.skills', canonical], ['public.materials', material.id],
        ['public.courses', lecture.id], ['public.skill_sources', source.id], ['public.study_sessions', study.id],
        ['public.session_events', genuine.id],
      ] as const) assert.equal((await db.admin`select * from ${db.admin(table)} where id=${id}`).length, 1, `${table} survives`)
      assert.equal((await db.admin`select * from public.notes where id=${note.id}`).length, 1)
      assert.equal((await db.admin`select * from private.exam_pdf_checkpoints where material_id=${material.id}`).length, 1)
      const after = await learning(db, f.student, f.course)
      assert.equal(after.states.get(canonical)?.proofs, 1)
      assert.notEqual(after.states.get(canonical)?.state, 'confirmed', 'deleted test answers must not leave mastery credit')
      assert.equal(after.answers.length, 2, 'the genuine study answer and other exam answer remain')
      await deleteExam(auth(f.student), String(doomed)) // A response lost after commit is safe to retry.
    })

    await t.test('ownership, exam kind and authenticated entry points protect every other record', async () => {
      const f = await fixture(db)
      const other = await fixture(db)
      const exam = await makeExam(db, f.student, f.course)
      const assignment = await makeExam(db, f.student, f.course, 'assignment')
      await saveExam(db, f.student, exam, f.course)
      const before = await records(db, exam)
      await deleteExam(auth(other.student), String(exam))
      await deleteExam(auth(f.student), String(assignment))
      await deleteExam(auth(f.student), '9007199254740991')
      assert.deepEqual(await records(db, exam), before)
      assert.equal((await db.admin`select * from public.deadlines where id=${assignment}`).length, 1)
      const crossUser = await as(db, { role: 'authenticated', sub: other.student }, tx => tx`delete from public.deadlines where id=${exam} returning id`)
      assert.equal(crossUser.length, 0)
      for (const who of [{ role: 'anon' as const }, { role: 'authenticated' as const, sub: f.student }]) {
        assert.equal(await errorCode(() => as(db, who, tx => tx`select private.delete_exam(${f.student},${exam})`)), '42501')
      }
      assert.equal(await errorCode(() => db.server`select private.remove_exam_learning()`), '42501')
      const unauthenticated = await DELETE(new Request('https://example.test/api/exam-practice/' + exam, { method: 'DELETE' }), {
        params: Promise.resolve({ id: String(exam) }),
      })
      assert.equal(unauthenticated.status, 401)
      assert.deepEqual(await records(db, exam), before)
    })

    await t.test('the original deadline-delete path cleans projections from every course the exam used', async () => {
      const f = await fixture(db)
      const exam = await makeExam(db, f.student, f.course)
      await saveExam(db, f.student, exam, f.course)
      const [moved] = await db.admin`insert into public.academy_courses(user_id,name) values(${f.student},'Second course') returning id`
      await as(db, { role: 'authenticated', sub: f.student }, tx => tx`update public.deadlines set course_id=${moved.id} where id=${exam}`)
      await saveExam(db, f.student, exam, Number(moved.id))
      assert.equal((await records(db, exam)).sessions, 2)
      const removed = await as(db, { role: 'authenticated', sub: f.student }, tx => tx`delete from public.deadlines where id=${exam} returning id`)
      assert.equal(removed.length, 1)
      assert.equal((await db.admin`select * from public.study_sessions where user_id=${f.student}`).length, 0)
      assert.equal((await records(db, exam)).events, 0)
      assert.equal((await db.admin`select * from public.skills where user_id=${f.student}`).length, 2)
    })

    await t.test('a concurrent save gives a retryable conflict without partially deleting any evidence', async () => {
      const f = await fixture(db)
      const exam = await makeExam(db, f.student, f.course)
      await saveExam(db, f.student, exam, f.course)
      const before = await records(db, exam)
      let locked!: () => void
      const ready = new Promise<void>(resolve => { locked = resolve })
      let release!: () => void
      const wait = new Promise<void>(resolve => { release = resolve })
      const saving = db.admin.begin(async tx => {
        await tx`select * from private.exam_practice where deadline_id=${exam} for update`
        locked()
        await wait
      })
      try {
        await ready
        await assert.rejects(deleteExam(auth(f.student), String(exam)), { status: 409 })
        assert.deepEqual(await records(db, exam), before)
      } finally {
        release()
        await saving
      }
      await deleteExam(auth(f.student), String(exam))
      assert.equal((await records(db, exam)).events, 0)
    })

    await t.test('deleting during model work invalidates the lease and later saves cannot recreate the exam', async () => {
      const f = await fixture(db)
      const exam = await makeExam(db, f.student, f.course, 'quiz', false)
      await saveExam(db, f.student, exam, f.course)
      const ticket = randomUUID()
      assert.equal((await db.server`select * from private.exam_practice_step(${f.student},${exam},${f.course},'claim',1,${ticket},null)`).length, 1)
      await deleteExam(auth(f.student), String(exam))
      assert.equal((await db.server`select * from private.exam_practice_step(${f.student},${exam},${f.course},'save',1,${ticket},${db.server.json(document([response()]))})`).length, 0)
      assert.equal((await db.server`select * from private.exam_practice_step(${f.student},${exam},${f.course},'claim',0,${randomUUID()},null)`).length, 0)
      assert.deepEqual(await records(db, exam), { deadline: 0, practice: 0, pdf: 0, sessions: 0, skills: 0, observations: 0, events: 0 })
    })

    await t.test('an unsaved exam can also be removed without any practice state or projections', async () => {
      const f = await fixture(db)
      const exam = await makeExam(db, f.student, f.course, 'exam', false)
      await deleteExam(auth(f.student), String(exam))
      assert.equal((await records(db, exam)).deadline, 0)
    })
  } finally {
    await closeTrustedDb()
    if (oldUrl === undefined) delete process.env.LYCEO_SERVER_DATABASE_URL
    else process.env.LYCEO_SERVER_DATABASE_URL = oldUrl
    await db.close()
  }
})

test('a pre-deletion database rejects the new API path without falling back to an incomplete delete', { skip: skipReason }, async () => {
  const db = await createTestDb({ before: '0023_exam_deletion.sql' })
  const oldUrl = process.env.LYCEO_SERVER_DATABASE_URL
  process.env.LYCEO_SERVER_DATABASE_URL = db.serverUrl
  try {
    const f = await fixture(db)
    const exam = await makeExam(db, f.student, f.course)
    await saveExam(db, f.student, exam, f.course)
    const before = await records(db, exam)
    await assert.rejects(deleteExam(auth(f.student), String(exam)), {
      status: 503,
      message: 'Exam deletion needs the latest Lyceo database update. Please try again after the update.',
    })
    assert.deepEqual(await records(db, exam), before)
  } finally {
    await closeTrustedDb()
    if (oldUrl === undefined) delete process.env.LYCEO_SERVER_DATABASE_URL
    else process.env.LYCEO_SERVER_DATABASE_URL = oldUrl
    await db.close()
  }
})
