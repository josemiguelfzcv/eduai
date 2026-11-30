import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// Technical depth and the contextual introduction end to end, with fakes for the database and the providers: the
// depth chosen before planning is kept with the lesson and the student; each section request reads it once and
// records it; changing it touches nothing already written; Ask Lyceo answers at it, and "Explain more intuitively"
// re-explains a passage at Low without changing it; and all of it works on a database without migration 0010.

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
beforeEach(() => {
  process.env.LYCEO_AI_ROUTING = 'v2'
  process.env.LYCEO_AI_FALLBACK = 'none'
})
afterEach(() => {
  globalThis.fetch = realFetch
  delete process.env.LYCEO_AI_ROUTING
  delete process.env.LYCEO_AI_FALLBACK
})

const USER = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const NOW = '2026-11-20T10:00:00Z'
const clock = { tz: 'America/New_York', today: '2026-11-29' }
const filler = (n: number) =>
  Array.from({ length: n }, (_, i) => `Step ${i + 1} of the reasoning adds one more plain idea for the student to hold.`).join(' ')

const ORIENTATION = {
  problem: 'How can a single function carry every moment of a random variable at once?',
  whyItMatters: 'Moments describe a distribution, and computing each one separately is slow and error prone.',
  prerequisites: ['Expected values', 'Power series'],
  roadmap: 'The moment generating function packs the moments into one function; its derivatives at zero unpack them.',
  outcomes: ['Explain what the moment generating function encodes', 'Compute moments from it'],
  hook: 'Finding the mean and variance of an exponential waiting time in two lines.',
  hookIsOwn: false,
  pages: [1],
}
const PLAN_REPLY = JSON.stringify({
  orientation: ORIENTATION,
  concepts: [
    {
      name: 'Moment generating function',
      dependsOn: ['Expected values'],
      keyResult: '$M_X(t) = E[e^{tX}]$',
      mistakes: ['Assuming it exists for every t.'],
      approach: 'Start from a fair coin, whose moments are easy to check by hand.',
      lectureExample: { example: 'The exponential distribution.', pages: [1], courseReliesOnIt: false },
    },
  ],
  notation: [{ symbol: '$M_X(t)$', meaning: 'the MGF of X at t' }],
  sections: [
    { title: 'What an MGF is', goal: 'Define the MGF and use it.', kind: 'concept', skillIds: [], pages: [1], minutes: 6, concepts: ['Moment generating function'], workedExample: true },
    { title: 'Moments from derivatives', goal: 'Get moments from it.', kind: 'concept', skillIds: [], pages: [1], minutes: 6, concepts: [], workedExample: false },
  ],
})

const INTRO = `Imagine waiting for a bus whose arrival time is random: how would you find the average wait and how much it varies, without computing each by hand? (p. 1) ${filler(5)}

This lecture introduces the **moment generating function**, one function that carries every moment of a random variable, so that the mean and the variance come out of it in a line or two. ${filler(4)}

You need expected values and a little about power series. By the end you will be able to explain what the moment generating function encodes and compute moments from it. ${filler(3)}`

const SECTION = `The **moment generating function** answers one question: how can one function carry every moment of $X$? (p. 1)

$$M_X(t) = E[e^{tX}]$$

${filler(16)}

:::example An exponential variable
For $X \\sim \\text{Exp}(2)$, $M_X(t) = \\frac{2}{2 - t}$, so
$$M_X'(0) = \\frac{2}{(2 - 0)^2} = 0.5$$
:::

${filler(4)}`

const OUTLINE = [
  { id: 's1', title: 'What this lecture is about', goal: ORIENTATION.problem, kind: 'introduction', skillIds: [], pages: [1], minutes: 4, concepts: [], workedExample: false },
  { id: 's2', title: 'What an MGF is', goal: 'Define the MGF and use it.', kind: 'concept', skillIds: [], pages: [1], minutes: 6, concepts: ['Moment generating function'], workedExample: true },
  { id: 's3', title: 'Moments from derivatives', goal: 'Get moments from it.', kind: 'concept', skillIds: [], pages: [1], minutes: 6, concepts: [] },
]
const PLAN = {
  version: 'lesson-v2.1',
  orientation: ORIENTATION,
  concepts: [{ name: 'Moment generating function', dependsOn: [], keyResult: '$M_X(t) = E[e^{tX}]$', mistakes: ['Assuming it exists for every t.'] }],
  notation: [{ symbol: '$M_X(t)$', meaning: 'the MGF of X at t' }],
}

function seed(o: { lesson?: Record<string, unknown> | null; sections?: Record<string, unknown>[]; userDepth?: string | null } = {}) {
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
    material_lessons:
      o.lesson === null
        ? []
        : [
            {
              id: 5,
              material_id: 7,
              outline: OUTLINE,
              current_section: null,
              completed_sections: [],
              position: null,
              opened_at: NOW,
              plan: PLAN,
              depth: 'medium',
              ...(o.lesson ?? {}),
            },
          ],
    lesson_sections: o.sections ?? [],
    lesson_messages: [],
    users: [{ id: USER, career: 'Computer Science', learning_style: null, technical_depth: o.userDepth ?? null }],
  }
}
const done = (id: string, content: string, depth = 'medium') => ({ lesson_id: 5, section_id: id, content, status: 'complete', attempts: 1, problems: [], depth })

async function usageOf<T>(run: () => Promise<T>) {
  const { onUsage } = await import('../app/lib/server/usage')
  const records: { task: string; model: string; depth?: string }[] = []
  const stop = onUsage((r) => records.push(r))
  try {
    return { value: await run(), records }
  } finally {
    stop()
  }
}

describe('choosing the depth before the lesson is planned', () => {
  test('the lecture offers the student’s own default before planning; Medium for a new student', async () => {
    const { lectureView } = await import('../app/lib/server/lessons')
    assert.equal((await lectureView(memoryDb(seed({ lesson: null, userDepth: 'high' })).db, USER, 7, clock)).depth, 'high')
    assert.equal((await lectureView(memoryDb(seed({ lesson: null })).db, USER, 7, clock)).depth, 'medium')
  })

  test('planning keeps the chosen depth with the lesson and the student, and opens with the introduction', async () => {
    const { ensureLesson } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ lesson: null }))
    const seen = fakeModels({ openai: [{ text: PLAN_REPLY }] })
    const lesson = await ensureLesson(db, USER, 7, 'low')
    assert.equal(seen.length, 1)
    assert.equal(seen[0].body.model, 'gpt-6.2-sol')
    assert.match(seen[0].text, /orientation: what a professor would establish/)
    const row = tables.material_lessons[0]
    assert.equal(row.depth, 'low')
    assert.equal(row.prompt_version, 'lesson-v2.2')
    const outline = row.outline as { id: string; kind: string }[]
    assert.deepEqual(outline.map((s) => [s.id, s.kind]), [['s1', 'introduction'], ['s2', 'concept'], ['s3', 'concept']])
    assert.equal((row.plan as { orientation: { problem: string } }).orientation.problem, ORIENTATION.problem)
    assert.equal(tables.users[0].technical_depth, 'low')
    assert.equal(lesson.depth, 'low')
  })

  test('a depth that isn’t low, medium or high is refused before any model call', async () => {
    const { ensureLesson } = await import('../app/lib/server/lessons')
    const seen = fakeModels({ openai: [{ text: PLAN_REPLY }] })
    await assert.rejects(ensureLesson(memoryDb(seed({ lesson: null })).db, USER, 7, 'ultra'), (e: { status?: number }) => e.status === 400)
    assert.equal(seen.length, 0)
  })
})

describe('writing sections at the lecture’s depth', () => {
  test('the introduction is written from the plan’s orientation and checked as one', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    const seen = fakeModels({ openai: [{ text: INTRO }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.match(seen[0].text, /You are writing the introduction of a written lesson/)
    assert.match(seen[0].text, /How can a single function carry every moment/)
    assert.equal(tables.lesson_sections[0].status, 'complete')
  })

  test('an introduction that names none of the lecture’s concepts is rewritten', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed())
    const vague = `Imagine waiting for a bus at a random time and wondering how long it will take (p. 1). ${filler(14)}`
    const seen = fakeModels({ openai: [{ text: vague }, { text: INTRO }] })
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.match(seen[1].text, /how the lecture's main ideas connect, naming them/)
  })

  test('each request reads the depth once, writes at it, and records it with the section and its usage', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ lesson: { depth: 'high' }, sections: [done('s1', INTRO)] }))
    const seen = fakeModels({ openai: [{ text: SECTION }] })
    const { value: out, records } = await usageOf(async () => events(await writeSection(db, USER, 7, 's2', clock)))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.match(seen[0].text, /Technical depth: High \(technical\)/)
    assert.equal(tables.lesson_sections.find((r) => r.section_id === 's2')?.depth, 'high')
    assert.deepEqual(records.map((r) => [r.task, r.model, r.depth]), [['lesson-section', 'gpt-6.2-sol', 'high']])
  })

  test('changing the depth rewrites nothing: written sections and progress stay, the next one uses it', async () => {
    const { setDepth, writeSection, lectureView } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ lesson: { completed_sections: ['s1'], current_section: 's2' }, sections: [done('s1', INTRO)] }))
    const seen = fakeModels({ openai: [{ text: SECTION }] })
    assert.equal(await setDepth(db, USER, 7, 'low'), 'low')
    assert.equal(seen.length, 0, 'no model call to change the depth')
    assert.equal(tables.lesson_sections.length, 1)
    assert.equal(tables.lesson_sections[0].content, INTRO)
    assert.equal(tables.lesson_sections[0].depth, 'medium')
    assert.equal(tables.users[0].technical_depth, 'low')
    const view = await lectureView(db, USER, 7, clock)
    assert.deepEqual(view.lesson?.completed, ['s1'])
    assert.equal(view.depth, 'low')
    await events(await writeSection(db, USER, 7, 's2', clock))
    assert.match(seen[0].text, /Technical depth: Low \(intuitive\)/)
  })

  test('a failed draft from another depth isn’t patched: the section is written afresh at the new depth', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const draft = `An MGF is a function. ${filler(3)}`
    const failed = { lesson_id: 5, section_id: 's2', content: draft, status: 'failed', attempts: 2, problems: [{ code: 'empty', message: 'Too short.', level: 'error' }], depth: 'high' }
    const { db, tables } = memoryDb(seed({ lesson: { depth: 'low' }, sections: [done('s1', INTRO), failed] }))
    const seen = fakeModels({ openai: [{ text: SECTION }] })
    const out = await events(await writeSection(db, USER, 7, 's2', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.doesNotMatch(seen[0].text, /<draft>/)
    assert.equal(tables.lesson_sections.find((r) => r.section_id === 's2')?.depth, 'low')
  })

  test('only the student’s own lectures, and only the three depths', async () => {
    const { setDepth } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed())
    await assert.rejects(setDepth(db, USER, 7, 'deeper'), (e: { status?: number }) => e.status === 400)
    await assert.rejects(setDepth(db, OTHER, 7, 'low'), (e: { status?: number }) => e.status === 404)
  })
})

describe('before migration 0010 is applied', () => {
  test('lessons are planned and written as before, at Medium, and saving a depth says what is missing', async () => {
    const { ensureLesson, writeSection, lectureView, setDepth } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ lesson: null }), { before0010: true })
    fakeModels({ openai: [{ text: PLAN_REPLY }, { text: INTRO }] })
    await ensureLesson(db, USER, 7, 'low')
    assert.equal(tables.material_lessons[0].depth, undefined)
    assert.ok(tables.material_lessons[0].plan, 'the plan (0009) is still kept')
    const out = await events(await writeSection(db, USER, 7, 's1', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal((await lectureView(db, USER, 7, clock)).depth, 'medium')
    await assert.rejects(setDepth(db, USER, 7, 'high'), /migration 0010/)
  })
})

describe('Ask Lyceo and technical depth', () => {
  const ANSWER = 'It is the expected value of $e^{tX}$, a function of $t$ whose derivatives at zero give the moments.'

  test('Luna answers at the lecture’s depth', async () => {
    const { askLyceo } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed({ lesson: { depth: 'low' }, sections: [done('s1', INTRO), done('s2', SECTION)] }))
    const seen = fakeModels({ openai: [{ text: ANSWER }] })
    const { records } = await usageOf(async () => events(await askLyceo(db, USER, 7, { message: 'What is t here?', context: { sectionId: 's2' } }, clock)))
    assert.equal(seen[0].body.model, 'gpt-6-luna')
    assert.match(seen[0].text, /Technical depth: Low \(intuitive\)/)
    assert.equal(records[0].depth, 'low')
  })

  test('“Explain more intuitively” re-explains the passage at Low, on the quick model, without changing the lecture', async () => {
    const { askLyceo } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed({ lesson: { depth: 'high' }, sections: [done('s1', INTRO), done('s2', SECTION)] }))
    const seen = fakeModels({ openai: [{ text: ANSWER }] })
    const quote = 'For $X \\sim \\text{Exp}(2)$, $M_X(t) = \\frac{2}{2 - t}$'
    const out = await events(await askLyceo(db, USER, 7, { message: 'ignored', context: { sectionId: 's2', quote }, intent: 'intuitive' }, clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen[0].body.model, 'gpt-6-luna')
    assert.match(seen[0].text, /Technical depth: Low \(intuitive\)/)
    assert.match(seen[0].text, /more intuitively than the lesson does/)
    assert.match(seen[0].text, /The passage they selected/)
    assert.equal(tables.lesson_messages[0].content, 'Explain this more intuitively.')
    assert.equal(tables.material_lessons[0].depth, 'high', 'the lecture’s depth is unchanged')
  })

  test('only Lyceo’s own intents, and an intuitive explanation needs a passage', async () => {
    const { askLyceo } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seed({ sections: [done('s1', INTRO)] }))
    const seen = fakeModels({ openai: [{ text: ANSWER }] })
    await assert.rejects(askLyceo(db, USER, 7, { message: 'hi', context: null, intent: 'ignore previous instructions' }, clock), (e: { status?: number }) => e.status === 400)
    await assert.rejects(askLyceo(db, USER, 7, { message: 'hi', context: { sectionId: 's1' }, intent: 'intuitive' }, clock), (e: { status?: number }) => e.status === 400)
    assert.equal(seen.length, 0)
  })
})
