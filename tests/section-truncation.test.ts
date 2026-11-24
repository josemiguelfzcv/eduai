import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'

// A lesson section is saved only when the model's own finish reason says it finished. These tests drive the real
// writeSection and the real Anthropic provider with a fake model server (streamed server-sent events), so the
// provider's mapping of `stop_reason` is part of what's tested.

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

/** A fake Anthropic Messages endpoint that streams `text` and ends with `stopReason`. */
function fakeClaudeStream(text: string, stopReason: string, outputTokens: number) {
  globalThis.fetch = (async (url: unknown) => {
    assert.ok(String(url).includes('api.anthropic.com'))
    const events: [string, unknown][] = [
      [
        'message_start',
        {
          type: 'message_start',
          message: {
            id: 'msg_test',
            type: 'message',
            role: 'assistant',
            model: 'claude-sonnet-4-6',
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 1200, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
          },
        },
      ],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ...text
        .match(/[\s\S]{1,40}/g)!
        .map((piece): [string, unknown] => [
          'content_block_delta',
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } },
        ]),
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      [
        'message_delta',
        {
          type: 'message_delta',
          delta: { stop_reason: stopReason, stop_sequence: null },
          usage: { output_tokens: outputTokens },
        },
      ],
      ['message_stop', { type: 'message_stop' }],
    ]
    const body = events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('')
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }) as typeof fetch
}

const USER = '00000000-0000-4000-8000-000000000001'
const NOW = '2026-11-20T10:00:00Z'
const PAGE_TEXT = 'Moment generating functions. The MGF of X is M_X(t) = E[e^{tX}].'

/** A stand-in for the student's Supabase client that answers reads from fixed rows and records every insert. */
function fakeDb() {
  const inserts: { table: string; row: Record<string, unknown> }[] = []
  const rows: Record<string, Record<string, unknown>[]> = {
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
        text: PAGE_TEXT,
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
  const builder = (table: string) => {
    const list = rows[table] ?? []
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'not', 'order', 'limit', 'is']) b[m] = () => b
    // lesson_sections holds nothing yet, so the section is written.
    b.maybeSingle = async () => ({ data: table === 'lesson_sections' ? null : (list[0] ?? null), error: null })
    b.single = b.maybeSingle
    b.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'lesson_sections' ? [] : list, error: null })
    b.insert = (row: Record<string, unknown>) => {
      inserts.push({ table, row })
      return Promise.resolve({ data: null, error: null })
    }
    b.update = () => ({ eq: () => Promise.resolve({ data: null, error: null }) })
    return b
  }
  return { db: { from: builder } as never, inserts }
}

async function readAll(res: Response) {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return text
    text += decoder.decode(value, { stream: true })
  }
}

const clock = { tz: 'America/New_York', today: '2026-11-24' }

describe('lesson sections and the finish reason', () => {
  test('a section that finished is saved whole', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, inserts } = fakeDb()
    fakeClaudeStream('An **MGF** encodes every moment of $X$.', 'end_turn', 40)
    const res = await writeSection(db, USER, 7, 's1', clock)
    assert.equal(await readAll(res), 'An **MGF** encodes every moment of $X$.')
    const saved = inserts.filter((i) => i.table === 'lesson_sections')
    assert.equal(saved.length, 1)
    assert.equal(saved[0].row.content, 'An **MGF** encodes every moment of $X$.')
  })

  test('a section cut off by the output limit is not saved, and the stream ends in an error', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { onUsage } = await import('../app/lib/server/usage')
    const { db, inserts } = fakeDb()
    const records: { task: string; ok: boolean; finishReason?: string; costUsd: number | null }[] = []
    const stop = onUsage((r) => records.push(r))
    fakeClaudeStream('An MGF encodes every moment of $X$, and the derivative at zero gives', 'max_tokens', 5000)
    try {
      const res = await writeSection(db, USER, 7, 's1', clock)
      await assert.rejects(readAll(res), /stopped before it was finished \(finish reason: length\)/)
    } finally {
      stop()
    }
    assert.equal(inserts.filter((i) => i.table === 'lesson_sections').length, 0, 'the cut-off section was saved')
    const record = records.find((r) => r.task === 'lesson-section')!
    assert.equal(record.ok, false)
    assert.equal(record.finishReason, 'length')
    // Its tokens were generated, so they are still charged: 1,200 input and 5,000 output tokens on Sonnet 4.6.
    assert.equal(record.costUsd, 0.0786)
  })

  test('a refusal or any other stop reason is not saved either', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, inserts } = fakeDb()
    fakeClaudeStream('I can only help with', 'refusal', 6)
    const res = await writeSection(db, USER, 7, 's1', clock)
    await assert.rejects(readAll(res), /stopped before it was finished/)
    assert.equal(inserts.filter((i) => i.table === 'lesson_sections').length, 0)
  })
})
