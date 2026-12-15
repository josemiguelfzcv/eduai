import test from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST } from '../../app/api/exam-practice/[id]/route'
import { examMetrics, initialPractice, nextQuestion } from '../../app/lib/exam-practice'
import { closeTrustedDb } from '../../app/lib/server/trusted-db'
import { fakeModels } from '../helpers/fakes'
import { createTestDb, makeUser, skipReason } from './harness'

test('an approved exam opens and grades a round with its blueprint provider after a retry', { skip: skipReason }, async () => {
  const db = await createTestDb()
  const previousFetch = globalThis.fetch
  const previousEnv = process.env
  process.env = { ...previousEnv, LYCEO_SERVER_DATABASE_URL: db.serverUrl, LYCEO_AI_ROUTING: 'v2',
    OPENAI_API_KEY: 'test', LYCEO_USAGE_LOG: 'off', LYCEO_AI_FALLBACK: 'none',
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.test', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test' }
  delete process.env.ANTHROPIC_API_KEY
  delete process.env.LYCEO_MODEL_SKILL_MAP
  delete process.env.LYCEO_GRADE_MODEL
  try {
    const student = await makeUser(db, 'exam-round@example.test')
    const [course] = await db.admin`insert into public.academy_courses(user_id,name) values (${student},'Responsible AI') returning id`
    const [exam] = await db.admin`insert into public.deadlines(user_id,course_id,title,kind,due_on)
      values (${student},${course.id},'Final','exam',current_date) returning id`
    const skill = { topic: 'Language models and probability', name: 'Compute a sequence probability',
      context: 'Use conditional probability.', source: 'Review', quote: 'Multiply the conditional probabilities.' }
    const skills = Array.from({ length: 44 }, (_, i) => ({ ...skill, name: i ? 'Skill ' + i : skill.name }))
    const plan = { profile: 'Justify each calculation.', basis: 'practice' as const, sources: ['Review'], skills }
    const state = { ...initialPractice('', plan), approved: true, key: null }
    await db.admin`insert into private.exam_practice(user_id,course_id,deadline_id,revision,state)
      values (${student},${course.id},${exam.id},2,${db.admin.json(state)}::jsonb)`
    const question = { prompt: 'If P(A)=0.5 and P(B|A)=0.4, what is P(A,B)? Explain.', facet: 'procedural', rubric: ['Use the product rule.'],
      solution: 'Multiply 0.5 by 0.4 to obtain 0.2.', hint: 'Think about conditional probability.' }
    const judgment = { ambiguity: 'none', points: [{ point: question.rubric[0], met: true, evidence: 'multiply' }],
      errorTag: '', feedback: 'Your product gives the joint probability.', confidence: 0.9 }
    const secondQuestion = { ...question, prompt: 'What is P(A,B) if P(A)=0.3 and P(B|A)=0.7? Explain.',
      solution: 'Use the product rule to get 0.21.' }
    const missed = { ...judgment, points: [{ point: question.rubric[0], met: false, evidence: 'none' }],
      feedback: 'Show how the two probabilities combine.' }
    const seen = fakeModels({ openai: [
      { status: 403, error: 'fixture provider detail' }, { text: JSON.stringify({ ...question, rubric: [] }) },
      { text: JSON.stringify(question) }, { text: JSON.stringify(judgment) }, { text: JSON.stringify(judgment) },
      { text: JSON.stringify(secondQuestion) }, { text: JSON.stringify(missed) }, { text: JSON.stringify(missed) },
      { text: JSON.stringify(judgment) },
    ] })
    const modelFetch = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (url.pathname === '/auth/v1/user') return Response.json({ id: student, aud: 'authenticated', role: 'authenticated' })
      if (url.pathname === '/rest/v1/deadlines') return Response.json([{ course_id: Number(course.id), topics: null }])
      return modelFetch(input, init)
    }
    const ctx = { params: Promise.resolve({ id: String(exam.id) }) }
    const url = 'https://example.test/api/exam-practice/' + exam.id
    const headers = { authorization: 'Bearer test', 'content-type': 'application/json' }
    const act = (body: object) => POST(new Request(url, { method: 'POST', headers, body: JSON.stringify(body) }), ctx)
    const start = { action: 'next', version: 2 }
    const denied = await act(start)
    assert.equal(denied.status, 502)
    assert.match((await denied.json()).error, /provider denied access/i)

    const opened = await act(start)
    assert.equal(opened.status, 200)
    const view = await opened.json()
    assert.equal(view.version, 3)
    assert.equal(view.state.current.prompt, question.prompt)
    assert.equal(view.state.blueprint.skills.length, 44)
    assert.equal(view.state.current.hint, null)
    assert.ok(!JSON.stringify(view).includes(question.solution))
    const reopened = await (await GET(new Request(url, { headers }), ctx)).json()
    assert.equal(reopened.state.current.id, view.state.current.id)
    assert.equal(seen.length, 3)
    const answer = { action: 'answer', version: 3, question: view.state.current.id, answer: 'I multiply the two probabilities to get 0.2.' }
    const graded = await act(answer)
    const after = await graded.json()
    assert.equal(graded.status, 200, after.error)
    assert.equal(after.state.history[0].verdict, 'correct')
    assert.equal(after.state.history[0].facet, 'procedural')
    assert.equal(after.state.current, null)
    assert.equal(after.version, 4)
    assert.equal(seen.length, 5) // one denied, one incomplete, one question, two independent gradings
    assert.ok(seen.every(r => r.provider === 'openai' && r.body.model === 'gpt-6-luna'))
    assert.equal((await act(answer)).status, 409)
    assert.equal(seen.length, 5)

    const second = await (await act({ action: 'next', version: after.version })).json()
    const original = await (await act({ action: 'answer', version: second.version, question: second.state.current.id,
      answer: 'I would add them.' })).json()
    const callsBeforeRetry = seen.length
    const retry = { action: 'retry', version: original.version }
    const reopenedQuestion = await (await act(retry)).json()
    assert.equal(reopenedQuestion.state.current.prompt, secondQuestion.prompt)
    assert.notEqual(reopenedQuestion.state.current.id, second.state.current.id)
    assert.equal(reopenedQuestion.state.current.retry, true)
    assert.equal((await act(retry)).status, 409)
    const resumed = await (await GET(new Request(url, { headers }), ctx)).json()
    assert.deepEqual(resumed, reopenedQuestion)
    assert.equal(seen.length, callsBeforeRetry)
    const revised = await (await act({ action: 'answer', version: resumed.version, question: resumed.state.current.id,
      answer: 'Multiply the two probabilities to get 0.21.' })).json()
    assert.deepEqual(revised.state.history.slice(0, -1), original.state.history)
    assert.equal(revised.state.history.at(-1).verdict, 'correct')
    assert.equal(revised.state.history.at(-1).assisted, true)
    assert.equal(revised.state.history.at(-1).retry, true)
    assert.equal(revised.state.blueprint.skills.length, 44)
    assert.deepEqual(nextQuestion(revised.state), nextQuestion(original.state))
    assert.equal(examMetrics(revised.state).independentCorrect, examMetrics(original.state).independentCorrect)
    assert.equal(seen.length, callsBeforeRetry + 1)
    assert.equal((await act({ action: 'retry', version: revised.version })).status, 409)
  } finally {
    globalThis.fetch = previousFetch
    process.env = previousEnv
    await closeTrustedDb()
    await db.close()
  }
})
