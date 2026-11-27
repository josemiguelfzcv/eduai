import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// The lesson pipeline end to end, with deterministic fakes for the database and the providers' streaming endpoints:
// a section is kept as complete only once it passes its checks; a failing one is rewritten alone, from its draft;
// what can't be fixed is kept as a failed draft and reported as such; sections written before statuses existed are
// checked again when read; and model routing, fallback and Ask Lyceo's escalation behave as configured.

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
const ROUTING_ENV = ['LYCEO_AI_ROUTING', 'LYCEO_AI_FALLBACK', 'LYCEO_MODEL', 'LYCEO_MODEL_LESSON', 'LYCEO_MODEL_ASK']
let saved: Record<string, string | undefined> = {}
beforeEach(() => {
  saved = Object.fromEntries(ROUTING_ENV.map((k) => [k, process.env[k]]))
  ROUTING_ENV.forEach((k) => delete process.env[k])
  process.env.OPENAI_API_KEY = 'test-key'
})
afterEach(() => {
  globalThis.fetch = realFetch
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]
  else process.env[k] = v
})

const USER = '00000000-0000-4000-8000-000000000001'
const NOW = '2026-11-20T10:00:00Z'
const clock = { tz: 'America/New_York', today: '2026-11-24' }

const filler = (n: number) =>
  Array.from({ length: n }, (_, i) => `Step ${i + 1} of the reasoning adds one more plain idea for the student to hold.`).join(' ')

/** A section that passes every check for the concept "Moment generating function", with a worked example. */
const GOOD = `The **moment generating function** answers one question: how can one function carry every moment of $X$ at once? (p. 1)

$$M_X(t) = E[e^{tX}]$$

Expanding $e^{tX}$ as a power series and taking expectations term by term shows why each derivative at zero gives a moment. ${filler(14)}

:::example An exponential variable
For $X \\sim \\text{Exp}(2)$ the MGF is $M_X(t) = \\frac{2}{2 - t}$ for $t < 2$, so
$$M_X'(0) = \\frac{2}{(2 - 0)^2} = 0.5$$
which matches $E[X] = 0.5$.
:::

:::note A common mistake
The MGF need not exist for every $t$: it exists only where the expectation is finite.
:::

${filler(6)}`

const OUTLINE = [
  {
    id: 's1',
    title: 'What an MGF is',
    goal: 'Define the MGF and use it.',
    kind: 'concept',
    skillIds: [],
    pages: [1],
    minutes: 6,
    concepts: ['Moment generating function'],
    workedExample: true,
  },
  { id: 's2', title: 'Moments from derivatives', goal: 'Get moments from it.', kind: 'concept', skillIds: [], pages: [1], minutes: 6 },
]
const PLAN = {
  version: 'lesson-v2',
  concepts: [
    {
      name: 'Moment generating function',
      dependsOn: [],
      keyResult: '$M_X(t) = E[e^{tX}]$',
      mistakes: ['Assuming the MGF exists for every t.'],
    },
  ],
  notation: [{ symbol: '$M_X(t)$', meaning: 'the MGF of X at t' }],
}

function seed(extra: { sections?: Record<string, unknown>[]; completed?: string[]; plan?: unknown } = {}) {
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
        outline: OUTLINE,
        current_section: null,
        completed_sections: extra.completed ?? [],
        position: null,
        opened_at: NOW,
        plan: extra.plan ?? null,
      },
    ],
    lesson_sections: extra.sections ?? [],
    lesson_messages: [],
    users: [{ id: USER, career: 'Computer Science', learning_style: null }],
  }
}

async function usageOf<T>(run: () => Promise<T>) {
  const { onUsage } = await import('../app/lib/server/usage')
  const records: { task: string; model: string; ok: boolean; finishReason?: string; costUsd: number | null; fallbackFrom?: string }[] = []
  const stop = onUsage((r) => records.push(r))
  try {
    return { value: await run(), records }
  } finally {
    stop()
  }
}

describe('a lesson section (today’s models)', () => {
  test('a section that passes its checks streams, is checked, and is kept as complete', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    const seen = fakeModels({ anthropic: [{ text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.deepEqual(out[0], { type: 'state', state: 'generating', attempt: 1 })
    assert.ok(out.some((e) => e.type === 'delta'))
    assert.deepEqual(out.at(-2), { type: 'state', state: 'validating', attempt: 1 })
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen.length, 1)
    assert.equal(seen[0].body.model, 'claude-sonnet-4-6')
    const row = tables.lesson_sections[0]
    assert.equal(row.status, 'complete')
    assert.equal(row.attempts, 1)
    assert.equal(row.model, 'claude-sonnet-4-6')
    assert.equal(tables.material_lessons[0].current_section, 's1')
  })

  test('a section too thin to teach is rewritten alone, from its draft and what failed; only the rewrite is kept', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    const thin = `An MGF is a useful function. ${filler(3)}`
    const seen = fakeModels({ anthropic: [{ text: thin }, { text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    const kinds = out.filter((e) => e.type !== 'delta').map((e) => (e.type === 'state' ? `${e.state}${e.attempt}` : e.type))
    assert.deepEqual(kinds, ['generating1', 'validating1', 'retrying2', 'reset', 'validating2', 'complete'])
    assert.equal(seen.length, 2)
    const rewrite = seen[1].text
    assert.match(rewrite, /did not pass Lyceo's checks/)
    assert.ok(rewrite.includes('An MGF is a useful function.'), 'the draft is in the rewrite request')
    assert.match(rewrite, /words of teaching/)
    // The rewrite is asked with the same section context: the outline and the lecture's pages.
    assert.match(rewrite, /<- write this one/)
    assert.match(rewrite, /Moment generating functions\. The MGF of X/)
    assert.equal(tables.lesson_sections.length, 1)
    assert.equal(tables.lesson_sections[0].status, 'complete')
    assert.equal(tables.lesson_sections[0].attempts, 2)
    assert.equal(tables.lesson_sections[0].content, GOOD.trim())
  })

  test('an empty section (a heading and nothing else) is written again from scratch', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    const seen = fakeModels({ anthropic: [{ text: '### What an MGF is' }, { text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    const kinds = out.filter((e) => e.type !== 'delta').map((e) => (e.type === 'state' ? `${e.state}${e.attempt}` : e.type))
    assert.deepEqual(kinds, ['generating1', 'validating1', 'generating2', 'reset', 'validating2', 'complete'])
    assert.equal(seen[1].text, seen[0].text, 'the same section, with the same context')
    assert.equal(tables.lesson_sections[0].status, 'complete')
  })

  test('a section cut off every time is never kept as complete: its draft is kept as failed, and its tokens are charged', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    fakeModels({ anthropic: [{ text: GOOD.slice(0, 900), stop: 'max_tokens', outputTokens: 5000 }] })
    const { value: out, records } = await usageOf(async () => events(await writeSection(db, USER, 7, 's1', clock)))
    const end = out.at(-1)
    assert.equal(end?.type, 'failed')
    assert.ok(end?.type === 'failed' && end.retryable)
    assert.match(end?.type === 'failed' ? end.message : '', /didn’t come out right/)
    const row = tables.lesson_sections[0]
    assert.equal(row.status, 'failed')
    assert.equal(row.attempts, 3)
    assert.ok((row.problems as { code: string }[]).some((p) => p.code === 'cut-off'))
    assert.deepEqual(
      records.map((r) => [r.task, r.ok, r.finishReason]),
      [
        ['lesson-section', false, 'length'],
        ['lesson-section-rewrite', false, 'length'],
        ['lesson-section-rewrite', false, 'length'],
      ],
    )
    // 1,200 input and 5,000 output tokens on Sonnet 4.6, each attempt.
    assert.equal(records[0].costUsd, 0.0786)
  })

  test('a failed section is retried from its kept draft, and the complete rewrite replaces it', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const draft = `An MGF is a function. ${filler(3)}`
    const { db, tables, log } = memoryDb(
      seed({
        sections: [
          {
            lesson_id: 5,
            section_id: 's1',
            content: draft,
            status: 'failed',
            attempts: 3,
            problems: [{ code: 'empty', message: 'The section has 40 words of teaching.', level: 'error' }],
          },
        ],
      }),
    )
    const seen = fakeModels({ anthropic: [{ text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out[0].type === 'state' && out[0].state, 'retrying')
    assert.equal(out.at(-1)?.type, 'complete')
    assert.ok(seen[0].text.includes('An MGF is a function.'), 'the rewrite starts from the kept draft')
    assert.ok(seen[0].text.includes('The section has 40 words of teaching.'))
    assert.equal(tables.lesson_sections.length, 1, 'no duplicate row')
    assert.equal(tables.lesson_sections[0].status, 'complete')
    assert.equal(tables.lesson_sections[0].attempts, 4)
    assert.ok(log.some((l) => l.op === 'update' && l.table === 'lesson_sections' && l.row.status === 'complete'))
  })

  test('a complete section is returned as it is, with no model call', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed({ sections: [{ lesson_id: 5, section_id: 's1', content: GOOD, status: 'complete', attempts: 1, problems: [] }] }))
    const seen = fakeModels({ anthropic: [{ text: 'unused' }] })
    const res = await writeSection(db, USER, 7, 's1', clock)
    assert.deepEqual(await res.json(), { content: GOOD })
    assert.equal(seen.length, 0)
  })

  test('a section is not written before the sections it builds on are complete', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed({ sections: [{ lesson_id: 5, section_id: 's1', content: 'x', status: 'failed', attempts: 3, problems: [] }] }))
    const seen = fakeModels({ anthropic: [{ text: GOOD }] })
    await assert.rejects(writeSection(db, USER, 7, 's2', clock), (err: { status?: number; message: string }) => {
      assert.equal(err.status, 409)
      assert.match(err.message, /What an MGF is/)
      return true
    })
    assert.equal(seen.length, 0)
  })

  test('sections kept before statuses existed are checked again when read: an empty one is reported, not shown', async () => {
    const { lectureView } = await import('../app/lib/server/lessons')
    const { db, log } = memoryDb(
      seed({
        sections: [{ lesson_id: 5, section_id: 's1', content: '### What an MGF is', status: null, attempts: 1, problems: [] }],
        completed: ['s1'],
      }),
    )
    const view = await lectureView(db, USER, 7, clock)
    assert.deepEqual(view.lesson?.sections, {})
    assert.match(view.lesson?.failed?.s1 ?? '', /didn’t come out right/)
    assert.deepEqual(view.lesson?.completed, [], 'a section that failed its checks doesn’t count as read')
    assert.ok(log.some((l) => l.op === 'update' && l.row.status === 'failed'), 'its status is kept')
  })

  test('the progress route can only mark complete sections as read', async () => {
    const { completeSections } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(
      seed({
        sections: [
          { lesson_id: 5, section_id: 's1', content: GOOD, status: null, attempts: 1, problems: [] },
          { lesson_id: 5, section_id: 's2', content: '', status: 'failed', attempts: 3, problems: [] },
        ],
      }),
    )
    assert.deepEqual([...((await completeSections(db, 7)) ?? [])], ['s1'])
  })

  test('before the migration is applied, sections are still written and kept as before', async () => {
    const { writeSection, lectureView } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed(), { unmigrated: true })
    fakeModels({ anthropic: [{ text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.deepEqual(Object.keys(tables.lesson_sections[0]).sort(), ['content', 'lesson_id', 'model', 'section_id'])
    const view = await lectureView(db, USER, 7, clock)
    assert.equal(view.lesson?.sections.s1, tables.lesson_sections[0].content)
  })
})

describe('lesson v2 routing (GPT-6.2 Sol)', () => {
  test('sections go to Sol with the documented options, the plan’s concepts and notation, and its own checks', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ plan: PLAN }))
    const seen = fakeModels({ openai: [{ text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    const body = seen[0].body
    assert.equal(seen[0].provider, 'openai')
    assert.equal(body.model, 'gpt-6.2-sol')
    assert.equal(body.store, false)
    assert.equal(body.service_tier, 'default')
    assert.deepEqual(body.reasoning, { effort: 'medium' })
    assert.equal(body.max_output_tokens, 20_000)
    assert.match(seen[0].text, /Concepts it is responsible for/)
    assert.match(seen[0].text, /Assuming the MGF exists for every t/)
    assert.match(seen[0].text, /the MGF of X at t/)
    assert.equal(tables.lesson_sections[0].model, 'gpt-6.2-sol')
  })

  test('a section that only mentions its concept is rewritten until it teaches it', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ plan: PLAN }))
    const passing = `${filler(30)} Lyceo will use an MGF later.\n\n:::example Numbers\n$$2 \\cdot 3 = 6$$\nand $$6 - 1 = 5$$\n:::`
    const seen = fakeModels({ openai: [{ text: passing }, { text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.match(seen[1].text, /never teaches .{0,2}Moment generating function|only mentioned in passing/)
    assert.equal(tables.lesson_sections[0].attempts, 2)
  })

  test('when Sol is unavailable the section falls back to today’s model, and the fallback is recorded', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ plan: PLAN }))
    const seen = fakeModels({ openai: [{ status: 404, error: 'The model gpt-6.2-sol does not exist or you do not have access to it.' }], anthropic: [{ text: GOOD }] })
    const { value: out, records } = await usageOf(async () => events(await writeSection(db, USER, 7, 's1', clock)))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.deepEqual(seen.map((s) => s.provider), ['openai', 'anthropic'])
    const fallback = records.find((r) => r.model === 'claude-sonnet-4-6')!
    assert.equal(fallback.fallbackFrom, 'gpt-6.2-sol')
    assert.equal(tables.lesson_sections[0].model, 'claude-sonnet-4-6')
  })

  test('with the fallback turned off, a provider failure is reported as one, and can be retried', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_AI_FALLBACK = 'none'
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ plan: PLAN }))
    const seen = fakeModels({ openai: [{ status: 404, error: 'no access' }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.deepEqual(out.at(-1), { type: 'failed', message: 'Lyceo couldn’t reach its writing model just now. Try again in a minute.', retryable: true })
    assert.equal(seen.length, 1)
    assert.equal(tables.lesson_sections.length, 0, 'nothing to keep: no draft was written')
  })

  test('a missing key is a configuration error: reported, not replaced by another model', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    delete process.env.OPENAI_API_KEY
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed({ plan: PLAN }))
    const seen = fakeModels({ anthropic: [{ text: GOOD }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    const end = out.at(-1)
    assert.equal(end?.type, 'failed')
    assert.ok(end?.type === 'failed' && !end.retryable)
    assert.equal(seen.length, 0)
  })
})

describe('Ask Lyceo', () => {
  const ANSWER = 'It is the expected value of $e^{tX}$, a function of $t$ whose derivatives at zero give the moments.'

  test('today’s Ask Lyceo answers on today’s model, and the answer is kept once it passes its check', async () => {
    const { askLyceo } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ sections: [{ lesson_id: 5, section_id: 's1', content: GOOD, status: 'complete', attempts: 1, problems: [] }] }))
    const seen = fakeModels({ anthropic: [{ text: ANSWER }] })
    const out = await events(await askLyceo(db, USER, 7, { message: 'What is M_X(t)?', context: { sectionId: 's1' } }, clock))
    assert.deepEqual(out.at(-1), { type: 'complete', content: ANSWER })
    assert.equal(seen[0].body.model, 'claude-sonnet-4-6')
    assert.deepEqual(tables.lesson_messages.map((m) => m.role), ['student', 'lyceo'])
  })

  test('v2: a quick question goes to Luna, with the selected passage and the teaching around it', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { askLyceo } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed({ plan: PLAN, sections: [{ lesson_id: 5, section_id: 's1', content: GOOD, status: 'complete', attempts: 1, problems: [] }] }))
    const seen = fakeModels({ openai: [{ text: ANSWER }] })
    const quote = 'For $X \\sim \\text{Exp}(2)$ the MGF is $M_X(t) = \\frac{2}{2 - t}$ for $t < 2$'
    const out = await events(await askLyceo(db, USER, 7, { message: 'Why only for t < 2?', context: { sectionId: 's1', quote } }, clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen[0].body.model, 'gpt-6-luna')
    assert.match(seen[0].text, /The passage they selected, with the teaching around it/)
    assert.match(seen[0].text, /the MGF of X at t/)
    assert.match(seen[0].text, /Assuming the MGF exists for every t/)
  })

  test('v2: a derivation goes to Sol, and an answer that fails its check is rewritten by Sol', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { askLyceo } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ plan: PLAN, sections: [{ lesson_id: 5, section_id: 's1', content: GOOD, status: 'complete', attempts: 1, problems: [] }] }))
    let seen = fakeModels({ openai: [{ text: ANSWER }] })
    await events(await askLyceo(db, USER, 7, { message: 'Can you derive E[X] from the MGF step by step?', context: null }, clock))
    assert.equal(seen[0].body.model, 'gpt-6.2-sol')

    seen = fakeModels({ openai: [{ text: 'It is $\\frac{1}{$.' }, { text: ANSWER }] })
    const out = await events(await askLyceo(db, USER, 7, { message: 'What is t here?', context: null }, clock))
    assert.deepEqual(seen.map((s) => s.body.model), ['gpt-6-luna', 'gpt-6.2-sol'])
    assert.ok(out.some((e) => e.type === 'reset'))
    assert.deepEqual(out.at(-1), { type: 'complete', content: ANSWER })
    assert.equal(tables.lesson_messages.filter((m) => m.role === 'lyceo').length, 2, 'only checked answers are kept')
  })
})
