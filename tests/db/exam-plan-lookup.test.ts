import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { GET } from '../../app/api/exam-practice/saved/route'
import { examMetrics, initialPractice, type Evidence } from '../../app/lib/exam-practice'
import { closeTrustedDb } from '../../app/lib/server/trusted-db'
import { createTestDb, makeUser, skipReason } from './harness'

test('a read-only lookup finds the original plan for duplicate finals, including completed exams', { skip: skipReason }, async () => {
  const db = await createTestDb()
  const oldEnv = process.env
  const oldFetch = globalThis.fetch
  process.env = { ...oldEnv, LYCEO_SERVER_DATABASE_URL: db.serverUrl, NEXT_PUBLIC_SUPABASE_URL: 'https://example.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test' }
  try {
    const student = await makeUser(db, 'owner@example.test')
    const other = await makeUser(db, 'other@example.test')
    async function createExam(user: string, course: number, skills: number, completed = false) {
      const [deadline] = await db.admin`insert into public.deadlines (user_id,course_id,title,due_on,kind,completed_at)
        values (${user},${course},'Final exam','2026-12-10','exam',${completed ? new Date() : null}) returning *`
      if (skills) {
        const ticket = randomUUID()
        const state = { approved: true, blueprint: { skills: Array(skills).fill({ name: 'A skill' }) }, key: { solution: 'Private solution' } }
        await db.server`select * from private.exam_practice_step(${user},${deadline.id},${course},'claim',0,${ticket},null)`
        await db.server`select * from private.exam_practice_step(${user},${deadline.id},${course},'save',0,${ticket},${db.server.json(state)})`
      }
      return deadline
    }
    const [course] = await db.admin`insert into public.academy_courses(user_id,name) values(${student},'Responsible AI') returning id`
    const [otherCourse] = await db.admin`insert into public.academy_courses(user_id,name) values(${other},'Responsible AI') returning id`
    await createExam(student, course.id, 0)
    const original = await createExam(student, course.id, 44, true)
    await createExam(other, otherCourse.id, 12)
    globalThis.fetch = async input => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (url.pathname === '/auth/v1/user') return Response.json({ id: student, role: 'authenticated', aud: 'authenticated' })
      assert.equal(url.pathname, '/rest/v1/deadlines')
      assert.equal(url.searchParams.get('user_id'), 'eq.' + student)
      assert.equal(url.searchParams.get('kind'), 'in.(exam,quiz)')
      const deadlines = await db.admin`select id::int,course_id::int,title,kind,due_on::text,topics,completed_at from public.deadlines order by id`
      // Even if a foreign candidate is supplied, the private function must exclude its saved plan.
      return Response.json(deadlines)
    }
    const req = new Request('https://example.test/api/exam-practice/saved', { headers: { authorization: 'Bearer test' } })
    const got = await GET(req)
    const response = await got.json()
    assert.equal(got.status, 200, response.error)
    assert.deepEqual(response.plans.map((e: { id: number; skills: number }) => [e.id, e.skills]), [[Number(original.id), 44]])
    assert.ok(!JSON.stringify(response).includes('Private solution'))
    assert.equal(got.headers.get('cache-control'), 'private, no-store')
    assert.equal((await GET(new Request(req.url))).status, 401)
    const [row] = await db.admin`select revision,lease from private.exam_practice where deadline_id=${original.id}`
    assert.equal(row.revision, 1)
    assert.equal(row.lease, null)
  } finally {
    globalThis.fetch = oldFetch
    process.env = oldEnv
    await closeTrustedDb()
    await db.close()
  }
})

test('legacy solution views and unanswered mock items have the same readiness in the saved list and full overview', { skip: skipReason }, async () => {
  const db = await createTestDb()
  const oldEnv = process.env
  const oldFetch = globalThis.fetch
  process.env = {
    ...oldEnv,
    LYCEO_SERVER_DATABASE_URL: db.serverUrl,
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test',
  }
  try {
    const student = await makeUser(db, 'legacy-exam@example.test')
    const [course] = await db.admin`insert into public.academy_courses(user_id,name)
      values (${student},'Responsible AI') returning id`
    const [deadline] = await db.admin`insert into public.deadlines(user_id,course_id,title,due_on,kind)
      values (${student},${course.id},'Final exam','2026-12-15','exam') returning id`
    const skills = ['Fairness', 'Privacy'].map((name) => ({
      name, topic: name, context: 'Private course context', source: 'Private source', quote: 'Private source quote',
    }))
    const state = {
      ...initialPractice('', { skills, profile: 'Explain each step', basis: 'lecture', sources: ['Private source'] }),
      approved: true,
      key: { accepted: ['Private solution'], solution: 'Private solution' },
    }
    for (const skill of [0, 1]) {
      for (const phase of ['topic', 'cumulative'] as const) {
        const e: Evidence = {
          skill, phase, level: 'exam', prompt: 'Question ' + skill + ' ' + phase,
          assisted: false, answer: 'Private student answer', verdict: 'correct', feedback: 'Correct', at: '2026-12-14',
        }
        state.history.push(e)
      }
    }
    // These predate kind and grading metadata. They must not become academic failures
    // merely because the lightweight list correctly excludes private answer content.
    state.history.push({
      skill: 0, phase: 'topic', level: 'exam', prompt: 'Worked example', assisted: true,
      verdict: 'incorrect', feedback: 'Review the steps', correction: 'Private worked steps', at: '2026-12-14',
    })
    state.history.push({
      skill: 1, phase: 'cumulative', level: 'exam', prompt: 'Unanswered mock question', assisted: false,
      mockId: 'legacy-paper', answer: '', verdict: 'incorrect', feedback: 'No answer submitted', at: '2026-12-14',
    })
    await db.admin`insert into private.exam_practice(user_id,course_id,deadline_id,revision,state)
      values (${student},${course.id},${deadline.id},3,${db.admin.json(state)}::jsonb)`
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (url.pathname === '/auth/v1/user')
        return Response.json({ id: student, role: 'authenticated', aud: 'authenticated' })
      assert.equal(url.pathname, '/rest/v1/deadlines')
      const deadlines = await db.admin`select id::int,course_id::int,title,kind,due_on::text,topics,completed_at
        from public.deadlines where user_id=${student} order by id`
      return Response.json(deadlines)
    }
    const response = await GET(new Request('https://example.test/api/exam-practice/saved', {
      headers: { authorization: 'Bearer test' },
    }))
    const result = await response.json()
    assert.equal(response.status, 200, result.error)
    const full = examMetrics(state)
    assert.equal(full.readiness, 100)
    assert.equal(full.attempts, 4)
    assert.equal(result.plans.length, 1)
    assert.equal(result.plans[0].readiness, full.readiness)
    assert.equal(result.plans[0].attempts, full.attempts)
    assert.equal(result.plans[0].skills, full.total)
    assert.doesNotMatch(JSON.stringify(result), /Private solution|Private worked steps|Private student answer|Private source/)
    const [stored] = await db.admin`select state,revision from private.exam_practice where deadline_id=${deadline.id}`
    assert.equal(stored.revision, 3)
    assert.deepEqual(stored.state.history, state.history)
  } finally {
    globalThis.fetch = oldFetch
    process.env = oldEnv
    await closeTrustedDb()
    await db.close()
  }
})
