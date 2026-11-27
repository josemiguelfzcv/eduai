import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// A lesson section is kept as complete only when the model's own finish reason says it finished (and it passes its
// checks: see lesson-reliability.test.ts). These tests drive the real writeSection and the real Anthropic provider with
// a fake model server (streamed server-sent events), so the provider's mapping of `stop_reason` is part of what's
// tested.

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL
delete process.env.LYCEO_AI_ROUTING

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const USER = '00000000-0000-4000-8000-000000000001'
const NOW = '2026-11-20T10:00:00Z'
const clock = { tz: 'America/New_York', today: '2026-11-24' }
const BODY = `An **MGF** encodes every moment of $X$ in one function: $M_X(t) = E[e^{tX}]$. ${Array.from(
  { length: 24 },
  (_, i) => `Sentence ${i + 1} explains one more step of the idea in plain words for the student.`,
).join(' ')}`

function seed() {
  return {
    materials: [
      {
        id: 7,
        user_id: USER,
        title: 'MGFs',
        kind: 'pdf',
        academy_course_id: 3,
        status: 'mapped',
        policy: 'study',
        failure: null,
        role: 'lecture',
        sequence: 1,
        lecture_date: null,
        created_at: NOW,
        pages: [{ n: 1, start: 0 }],
        text: 'Moment generating functions. The MGF of X is M_X(t) = E[e^{tX}].',
      },
    ],
    academy_courses: [{ id: 3, name: 'Stat 201', user_id: USER }],
    material_lessons: [
      {
        id: 5,
        material_id: 7,
        outline: [{ id: 's1', title: 'What an MGF is', goal: 'Define it.', kind: 'concept', skillIds: [], pages: [1], minutes: 5 }],
        current_section: null,
        completed_sections: [],
        position: null,
        opened_at: NOW,
      },
    ],
    users: [{ id: USER, career: 'Computer Science', learning_style: null }],
  }
}

describe('lesson sections and the finish reason', () => {
  test('a section that finished is kept whole, as complete', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    fakeModels({ anthropic: [{ text: BODY, stop: 'end_turn', outputTokens: 400 }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.deepEqual(out.at(-1), { type: 'complete', content: BODY })
    assert.equal(tables.lesson_sections.length, 1)
    assert.equal(tables.lesson_sections[0].content, BODY)
    assert.equal(tables.lesson_sections[0].status, 'complete')
  })

  test('a section cut off by the output limit is never kept as complete, and its tokens are still charged', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { onUsage } = await import('../app/lib/server/usage')
    const { db, tables } = memoryDb(seed())
    const records: { task: string; ok: boolean; finishReason?: string; costUsd: number | null }[] = []
    const stop = onUsage((r) => records.push(r))
    fakeModels({ anthropic: [{ text: BODY.slice(0, 700), stop: 'max_tokens', outputTokens: 5000 }] })
    try {
      const out = await events(await writeSection(db, USER, 7, 's1', clock))
      assert.equal(out.at(-1)?.type, 'failed')
      assert.ok(!out.some((e) => e.type === 'complete'))
    } finally {
      stop()
    }
    assert.notEqual(tables.lesson_sections[0]?.status, 'complete', 'the cut-off section was kept as complete')
    const record = records.find((r) => r.task === 'lesson-section')!
    assert.equal(record.ok, false)
    assert.equal(record.finishReason, 'length')
    // Its tokens were generated, so they are still charged: 1,200 input and 5,000 output tokens on Sonnet 4.6.
    assert.equal(record.costUsd, 0.0786)
  })

  test('a refusal or any other stop reason is not kept as complete either', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    fakeModels({ anthropic: [{ text: 'I can only help with', stop: 'refusal', outputTokens: 6 }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'failed')
    assert.notEqual(tables.lesson_sections[0]?.status, 'complete')
  })
})
