/* eslint-disable @typescript-eslint/no-explicit-any */
import test from 'node:test'
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import type { Evidence } from '../../app/lib/exam-practice'
import { loadLearning } from '../../app/lib/server/learning-data'
import { studentMemory } from '../../app/lib/adaptive/student-memory'
import { memoryDb } from '../helpers/fakes'
import { as, createTestDb, errorCode, makeUser, skipReason, type TestDb } from './harness'

const response = (over: Partial<Evidence> = {}): Evidence => ({
  kind: 'response', questionId: randomUUID(), skill: 0, facet: 'conceptual', phase: 'topic', level: 'exam',
  prompt: 'Explain statistical parity with an example.', assisted: false, answer: 'The selection rates are equal.',
  verdict: 'correct', feedback: 'The condition and reasoning are correct.', correction: 'Compare selection rates.',
  grading: { grader: 'model', graderVersion: 'test-grader-v1', ambiguity: 'none', needsReview: false, doubleGraded: true },
  at: '2026-11-17T12:00:00.000Z', ...over,
})
const skill = (name = 'Statistical parity', over: Record<string, unknown> = {}) => ({
  topic: 'Fairness', name, context: 'Explain statistical parity and distinguish it from other fairness criteria.',
  source: 'Responsible AI lecture 4', quote: 'Selection rates are equal across groups.', ...over,
})
const document = (history: Evidence[] = [response()], skills = [skill()]): Record<string, any> => ({
  scope: 'lectures-1-8', approved: true, blueprint: { skills, profile: 'Explain and justify.', basis: 'practice', sources: ['lecture 4'] },
  history, round: { phase: 'topic', start: 0, skills: [0] }, current: null,
  key: { solution: 'PRIVATE UNANSWERED KEY' }, papers: [{ title: 'Practice final', text: 'PRIVATE PAPER' }],
})

async function fixture(db: TestDb) {
  const student = await makeUser(db, `${randomUUID()}@example.test`)
  const [course] = await db.admin`insert into public.academy_courses(user_id,name) values(${student},'Responsible AI') returning id`
  const [exam] = await db.admin`insert into public.deadlines(user_id,course_id,title,due_on)
    values(${student},${course.id},'Final',current_date) returning id`
  const step = (op: string, version: number, ticket: string | null, payload: unknown = null, user = student, courseId = course.id) => db.server`
    select * from private.exam_practice_step(${user},${exam.id},${courseId},${op},${version},${ticket},${payload === null ? null : db.server.json(payload as never)}::jsonb)`
  let version = 0
  const save = async (payload: unknown) => {
    const ticket = randomUUID()
    assert.equal((await step('claim', version, ticket)).length, 1)
    const saved = await step('save', version, ticket, payload)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].version, ++version)
    return saved[0].document as Record<string, any>
  }
  const events = () => db.admin`select * from public.session_events where user_id=${student} order by id`
  return { student, course: Number(course.id), exam: Number(exam.id), step, save, events }
}

test('Exam Readiness publishes one owner-scoped, append-only course evidence record', { skip: skipReason }, async (t) => {
  const db = await createTestDb()
  try {
    await t.test('canonical exact names are reused; foreign IDs and other courses cannot receive credit', async () => {
      const f = await fixture(db)
      const other = await fixture(db)
      const [otherCourse] = await db.admin`insert into public.academy_courses(user_id,name) values(${f.student},'Other course') returning id`
      const [canonical] = await db.admin`insert into public.skills(user_id,academy_course_id,name,objective,facets)
        values(${f.student},${f.course},' STATISTICAL PARITY ','Existing objective',array['conceptual']) returning id`
      const [wrongCourse] = await db.admin`insert into public.skills(user_id,academy_course_id,name)
        values(${f.student},${otherCourse.id},'Statistical parity') returning id`
      const [foreign] = await db.admin`insert into public.skills(user_id,academy_course_id,name)
        values(${other.student},${other.course},'Statistical parity') returning id`
      const first = response({ criteria: [{ point: 'Equal selection rates', met: true }] })
      const payload = document([first, response({ skill: 1, questionId: 'new-skill', facet: 'application', at: '2026-11-17T12:02:00Z' })], [
        skill('Statistical parity', { knowledgeSkillId: Number(foreign.id) }),
        skill('Equalized odds', { context: 'x'.repeat(400), knowledgeSkillId: Number(wrongCourse.id) }),
      ])
      const saved = await f.save(payload)
      const ids = saved.blueprint.skills.map((s: any) => s.knowledgeSkillId)
      assert.equal(ids[0], Number(canonical.id))
      assert.notEqual(ids[1], Number(foreign.id))
      assert.notEqual(ids[1], Number(wrongCourse.id))
      assert.deepEqual(saved.blueprint.knowledgeSync, {
        linkedSkills: 2, totalSkills: 2, status: 'complete', policyVersion: 'exam-learning-v1',
      })
      const created = await db.admin`select * from public.skills where id=${ids[1]}`
      assert.equal(created[0].objective.length, 300)
      const records = await f.events()
      assert.equal(records.length, 2)
      assert.equal(Number(records[0].skill_id), Number(canonical.id))
      assert.equal(records[0].attempt_mode, 'independent')
      assert.equal(records[0].grader, 'model')
      assert.equal(records[0].grader_version, 'test-grader-v1')
      assert.equal(records[0].double_graded, true)
      assert.equal(records[0].needs_review, false)
      assert.equal(records[0].rubric_met, 1)
      assert.equal(records[0].rubric_total, 1)
      assert.equal(records[0].item.exam.skill.source, 'Responsible AI lecture 4')
      assert.equal(records[0].item.exam.skill.quote, 'Selection rates are equal across groups.')
      assert.equal(records[0].item.exam.questionId, first.questionId)
      assert.equal(records[1].facet, 'application')
      assert.equal(records[0].source, 'practice')
      const sessions = await db.admin`select * from public.study_sessions where user_id=${f.student}`
      assert.equal(sessions.length, 1)
      assert.equal(sessions[0].mode, 'exam_practice')
      assert.equal(sessions[0].status, 'completed')
      assert.ok(sessions[0].ended_at)
      assert.equal(Number(records[0].study_session_id), Number(sessions[0].id))
      assert.equal(sessions[0].items.length, 2)
      assert.doesNotMatch(JSON.stringify([records, sessions]), /PRIVATE UNANSWERED KEY|PRIVATE PAPER/)
      assert.equal((await other.events()).length, 0)
      assert.equal((await db.admin`select * from public.session_events where skill_id=${wrongCourse.id}`).length, 0)
    })

    await t.test('bookmarks, retries of save, renamed skills and changed scope do not duplicate or transfer old evidence', async () => {
      const f = await fixture(db)
      let payload = await f.save(document())
      const canonical = payload.blueprint.skills[0].knowledgeSkillId
      const original = (await f.events())[0]
      payload.history[0].marked = true
      payload.history[0].feedback = 'A different display message.'
      payload = await f.save(payload)
      assert.equal((await f.events()).length, 1)
      assert.equal((await f.events())[0].item.exam.feedback, 'The condition and reasoning are correct.')
      await db.admin`update public.skills set name='Parity of selection rates' where id=${canonical}`
      payload = await f.save(payload)
      assert.equal(payload.blueprint.skills[0].knowledgeSkillId, canonical, 'the saved mapping survives a student rename')
      assert.equal((await db.admin`select * from public.skills where user_id=${f.student}`).length, 1)
      const oldHistory = payload.history
      payload = document(oldHistory, [skill('Counterfactual fairness', { knowledgeSkillId: canonical })])
      payload.scope = 'changed-scope'
      payload = await f.save(payload)
      const changed = payload.blueprint.skills[0].knowledgeSkillId
      assert.notEqual(changed, canonical)
      assert.equal((await f.events()).length, 1, 'the same response cannot move to the new objective')
      assert.equal(Number((await f.events())[0].skill_id), Number(original.skill_id))
      payload.history.push(response({ prompt: 'Explain a counterfactual intervention.', at: '2026-11-18T12:00:00Z' }))
      await f.save(payload)
      assert.equal(Number((await f.events())[1].skill_id), changed)
    })

    await t.test('invalid and ambiguous names remain private with an explicit partial-link status', async () => {
      const f = await fixture(db)
      const saved = await f.save(document([response({ skill: 1 })], [
        skill('Statistical parity'), skill('x'.repeat(121), { knowledgeSkillId: 777 }),
        skill('Calibration', { topic: 'Probability' }), skill('Calibration', { topic: 'Instrumentation' }),
      ]))
      assert.deepEqual(saved.blueprint.knowledgeSync, {
        linkedSkills: 1, totalSkills: 4, status: 'partial', policyVersion: 'exam-learning-v1',
      })
      assert.equal(saved.blueprint.skills[1].name.length, 121)
      assert.equal(saved.blueprint.skills[1].knowledgeSkillId, undefined)
      assert.equal(saved.blueprint.skills[2].knowledgeSkillId, undefined)
      assert.equal(saved.history.length, 1)
      assert.equal((await f.events()).length, 0)
      assert.equal((await db.admin`select * from public.study_sessions where user_id=${f.student}`).length, 0)
    })

    await t.test('only finished mock results publish; staged grades and even premature history stay private', async () => {
      const f = await fixture(db)
      const mockId = randomUUID()
      const grade = response({ mockId })
      let payload = document([])
      payload.mock = { id: mockId, graded: 1, items: [{ prompt: 'An unanswered question' }] }
      payload.stagedGrades = [grade]
      payload.mockKeys = [{ solution: 'PRIVATE FUTURE SOLUTION' }]
      payload = await f.save(payload)
      assert.equal((await f.events()).length, 0)
      payload.history = [grade]
      payload.results = [{ id: mockId, grades: [grade] }]
      payload = await f.save(payload)
      assert.equal((await f.events()).length, 0, 'a running mock never exposes its graded answers')
      delete payload.mock
      payload.results = []
      payload = await f.save(payload)
      assert.equal((await f.events()).length, 0, 'a completed result must accompany mock evidence')
      payload.results = [{ id: mockId, grades: [grade] }]
      delete payload.stagedGrades
      delete payload.mockKeys
      payload = await f.save(payload)
      const records = await f.events()
      assert.equal(records.length, 1)
      assert.equal(records[0].source, 'reassessment')
      assert.equal(records[0].item.exam.mockId, mockId)
      assert.doesNotMatch(JSON.stringify(records), /PRIVATE FUTURE SOLUTION/)
      await f.save(payload)
      assert.equal((await f.events()).length, 1)
    })

    await t.test('legacy assessments stay pending; help, retries, clarification and learning actions remain distinguishable', async () => {
      const f = await fixture(db)
      const legacy = response({ grading: undefined, facet: undefined })
      const sameDay = '2026-11-17T12:00:00Z'
      const payload = document([
        legacy,
        response({ questionId: 'hinted', assisted: true, at: sameDay }),
        response({ questionId: 'retry', retry: true, at: sameDay }),
        response({ questionId: 'clarified', retry: true, clarification: true, at: sameDay }),
        response({ questionId: 'familiar', repeated: true, at: sameDay }),
        response({ questionId: 'shown', kind: 'solution_view', answer: undefined, assisted: true, verdict: 'incorrect' }),
        response({ questionId: 'omitted', kind: 'omission', answer: '', verdict: 'incorrect' }),
        response({ questionId: 'unclear', verdict: 'unclear' }),
        response({ questionId: 'disagreement', grading: { grader: 'model', graderVersion: 'v1', ambiguity: 'grade disagreement', needsReview: true, doubleGraded: false } }),
        response({ questionId: 'no-facet', facet: undefined }),
        response({ questionId: 'bad-time', at: 'not-a-date' }),
        response({ questionId: 'rule', grading: { grader: 'rule', graderVersion: 'exact-v1', ambiguity: 'none', needsReview: false, doubleGraded: null } }),
      ])
      await f.save(payload)
      const records = await f.events()
      const byQuestion = new Map(records.map((r) => [r.item.exam.questionId, r]))
      assert.equal(records[0].grader, null)
      assert.equal(records[0].double_graded, null)
      assert.equal(records[0].needs_review, true)
      assert.equal(records[0].correct, null)
      assert.equal(byQuestion.get('hinted')?.attempt_mode, 'assisted')
      assert.equal(byQuestion.get('retry')?.attempt_mode, 'assisted')
      assert.equal(byQuestion.get('clarified')?.attempt_mode, 'independent')
      assert.equal(byQuestion.get('clarified')?.novel, false)
      assert.equal(byQuestion.get('familiar')?.attempt_mode, 'assisted')
      for (const id of ['shown', 'omitted', 'unclear']) {
        assert.equal(byQuestion.get(id)?.verdict, 'unclear')
        assert.equal(byQuestion.get(id)?.correct, null)
      }
      assert.equal(byQuestion.get('shown')?.item.solution, 'Compare selection rates.')
      for (const id of ['omitted', 'unclear', 'disagreement']) assert.equal(byQuestion.get(id)?.item.solution, undefined)
      assert.equal(byQuestion.get('disagreement')?.double_graded, false)
      assert.equal(byQuestion.get('disagreement')?.needs_review, true)
      assert.equal(byQuestion.get('no-facet')?.needs_review, true)
      assert.equal(byQuestion.get('no-facet')?.item.exam.facet, null)
      assert.equal(byQuestion.get('bad-time')?.needs_review, true)
      assert.equal(byQuestion.get('rule')?.needs_review, false)
      assert.equal(byQuestion.get('rule')?.double_graded, null)
    })

    await t.test('only the valid lease can publish and a projection failure rolls the entire save back', async () => {
      const f = await fixture(db)
      const oldTicket = randomUUID()
      const newTicket = randomUUID()
      assert.equal((await f.step('claim', 0, oldTicket)).length, 1)
      await db.admin`update private.exam_practice set lease_until=now()-interval '1 second' where deadline_id=${f.exam}`
      assert.equal((await f.step('claim', 0, newTicket)).length, 1)
      assert.equal((await f.step('save', 0, oldTicket, document())).length, 0)
      assert.equal((await f.events()).length, 0)
      assert.equal((await db.admin`select * from public.skills where user_id=${f.student}`).length, 0)

      // A failing event constraint simulates a write failure after the helper has
      // created its skill and session. None of those rows may escape the save.
      await db.admin.unsafe(`alter table public.session_events add constraint test_projection_failure check (question <> 'force-projection-failure')`)
      try {
        assert.equal(await errorCode(() => f.step('save', 0, newTicket, document([response({ prompt: 'force-projection-failure' })]))), '23514')
        assert.equal((await f.events()).length, 0)
        assert.equal((await db.admin`select * from public.skills where user_id=${f.student}`).length, 0)
        assert.equal((await db.admin`select * from public.study_sessions where user_id=${f.student}`).length, 0)
        const [stillClaimed] = await db.admin`select * from private.exam_practice where deadline_id=${f.exam}`
        assert.equal(stillClaimed.revision, 0)
        assert.equal(stillClaimed.lease, newTicket)
        assert.equal(stillClaimed.state, null)
      } finally {
        await db.admin.unsafe('alter table public.session_events drop constraint test_projection_failure')
      }
      assert.equal((await f.step('save', 0, newTicket, document()))[0].version, 1)
      assert.equal((await f.step('save', 0, newTicket, document())).length, 0)
      assert.equal((await f.events()).length, 1)
    })

    await t.test('RLS protects evidence, private ledgers and helper execution from other users and direct server writes', async () => {
      const f = await fixture(db)
      const other = await fixture(db)
      const saved = await f.save(document())
      const event = (await f.events())[0]
      assert.equal((await f.step('claim', 1, randomUUID(), null, other.student)).length, 0)
      assert.equal((await f.step('claim', 1, randomUUID(), null, f.student, other.course)).length, 0)
      const own = await as(db, { role: 'authenticated', sub: f.student }, (tx) => tx`select * from public.session_events where id=${event.id}`)
      const invisible = await as(db, { role: 'authenticated', sub: other.student }, (tx) => tx`select * from public.session_events where id=${event.id}`)
      assert.equal(own.length, 1)
      assert.equal(invisible.length, 0)
      for (const name of ['exam_learning_sessions', 'exam_learning_skills', 'exam_learning_observations']) {
        assert.equal(await errorCode(() => as(db, { role: 'authenticated', sub: f.student }, (tx) => tx.unsafe(`select * from private.${name}`))), '42501')
        assert.equal(await errorCode(() => db.server.unsafe(`select * from private.${name}`)), '42501')
      }
      const direct = () => db.server`select private.project_exam_learning(${f.student},${f.exam},${f.course},${db.server.json(saved)}::jsonb)`
      assert.equal(await errorCode(direct), '42501')
      assert.equal(await errorCode(() => as(db, { role: 'authenticated', sub: f.student }, (tx) => tx`
        insert into public.session_events(user_id,skill_id,study_session_id,verdict)
          values(${f.student},${event.skill_id},${event.study_session_id},'correct')`)), '42501')
      const changed = await as(db, { role: 'authenticated', sub: f.student }, (tx) => tx`
        update public.session_events set verdict='incorrect' where id=${event.id} returning id`)
      const removed = await as(db, { role: 'authenticated', sub: f.student }, (tx) => tx`
        delete from public.session_events where id=${event.id} returning id`)
      assert.equal(changed.length, 0)
      assert.equal(removed.length, 0)
      assert.equal((await f.events())[0].verdict, 'correct')
    })

    await t.test('the shared learning reader sees exam proofs, preserves the recall clock and never resumes the completed exam session', async () => {
      const f = await fixture(db)
      const payload = document([
        response({ questionId: 'first-day', at: '2026-11-17T12:00:00Z' }),
        response({ questionId: 'second-day', prompt: 'Compare two selection policies for statistical parity.', at: '2026-11-18T12:00:00Z' }),
        response({ questionId: 'help-later', assisted: true, at: '2026-11-24T12:00:00Z' }),
        response({ questionId: 'omit-later', kind: 'omission', verdict: 'incorrect', answer: '', at: '2026-11-24T12:01:00Z' }),
        response({ questionId: 'familiar-later', repeated: true, at: '2026-11-24T12:02:00Z' }),
      ])
      const saved = await f.save(payload)
      const [skills, sessions, events] = await as(db, { role: 'authenticated', sub: f.student }, async (tx) => Promise.all([
        tx`select to_jsonb(s) as row from public.skills s`,
        tx`select to_jsonb(s) as row from public.study_sessions s order by last_active_at desc`,
        tx`select to_jsonb(e) || jsonb_build_object('solution', e.item->>'solution',
          'observed_assistance', e.item->'exam'->'assisted', 'repeated_question', e.item->'exam'->'repeated') as row from public.session_events e`,
      ]))
      const { db: reader } = memoryDb({
        skills: skills.map((s) => s.row), study_sessions: sessions.map((s) => s.row),
        session_events: events.map((e) => e.row), skill_sources: [], materials: [],
      })
      const learning = await loadLearning(reader, { userId: f.student, courseId: f.course, tz: 'UTC', today: '2026-11-24' })
      const state = learning.states.get(saved.blueprint.skills[0].knowledgeSkillId)!
      assert.equal(learning.answers.length, 5)
      assert.equal(state.proofs, 2)
      assert.equal(state.state, 'confirmed')
      assert.equal(state.lastIndependentDay, '2026-11-18')
      assert.equal(state.reviewDueOn, '2026-11-25')
      assert.equal(state.wrongOfLast3, 0)
      assert.equal(learning.sessions[0].status, 'completed')
      assert.equal(learning.sessions[0].mode, 'exam_practice')
      const familiar = learning.answers.find((e) => e.repeated)!
      assert.equal(familiar.assisted, false)
      const remembered = studentMemory({ today: '2026-11-24', profile: { major: null, styleId: null, depth: null },
        skills: learning.active, evidence: [familiar] })
      assert.equal(remembered.help, 'none')
      assert.equal(remembered.support, 'standard')
    })
  } finally {
    await db.close()
  }
})
