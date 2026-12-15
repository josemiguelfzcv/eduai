import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { adaptiveEnabled } from '../app/lib/server/adaptive'
import { ensureLesson } from '../app/lib/server/lessons'
import {
  keepPlan,
  LESSON_V2_2,
  LESSON_V2_3,
  LESSON_V2_4,
  planRequest,
  planSchema,
  planSchemaAdaptive,
  planSchemaAdaptiveWithFigures,
  planSchemaWithFigures,
  type LessonPlan,
  type PlanInput,
} from '../app/lib/server/prompts-v2'
import { plannerAnswer, WANTED_FIGURE } from '../bench/adaptive/canned'
import { CLOCK, COHORT, ISOLATED, student, WRONG_HALF, WRONG_SUBTREE } from '../bench/adaptive/cohort'
import { COURSE_NAME, TARGET } from '../bench/adaptive/course'
import { dryRun, examinable } from '../bench/adaptive/harness'
import { rowsOf } from '../bench/adaptive/rows'
import { fakeModels, memoryDb } from './helpers/fakes'

// The Personalized Planner (behind LYCEO_ADAPTIVE): a lesson's plan is made for the student in front of it, from what
// the course has already taught and what their own answers establish. What the lesson covers is still the lecture's;
// what the plan says about the student is held to what the planner was shown. With the flag off, nothing changes
// (tests/figures-plan.test.ts holds every request to what it was, byte for byte).

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
const realLog = console.log
beforeEach(() => {
  process.env.LYCEO_AI_ROUTING = 'v2'
  process.env.LYCEO_AI_FALLBACK = 'none'
})
afterEach(() => {
  globalThis.fetch = realFetch
  console.log = realLog
  delete process.env.LYCEO_AI_ROUTING
  delete process.env.LYCEO_AI_FALLBACK
  delete process.env.LYCEO_ADAPTIVE
  delete process.env.LYCEO_FIGURES
})

const input = { courseName: COURSE_NAME, lectureTitle: TARGET.title, skills: TARGET.skills, pages: TARGET.pages, graded: false }
const KNOWN = { known: { skillIds: new Set(TARGET.skills.map((s) => s.id)), pages: new Set(TARGET.pages.map((p) => p.n)) }, pageNumbers: TARGET.pages.map((p) => p.n), lectureTitle: TARGET.title }
const concept = (plan: LessonPlan, name: string) => plan.concepts.find((c) => c.name === name)!

describe('LYCEO_ADAPTIVE', () => {
  test('is off unless it says on', () => {
    for (const value of [undefined, '', 'off', '0', 'false', 'no', 'yes', 'adaptive']) assert.equal(adaptiveEnabled({ LYCEO_ADAPTIVE: value }), false, `${value}`)
    for (const value of ['on', 'ON', ' on ', '1', 'true', 'True']) assert.equal(adaptiveEnabled({ LYCEO_ADAPTIVE: value }), true, value)
  })

  test('is documented, and left empty, in .env.example', () => {
    assert.match(readFileSync(join(process.cwd(), '.env.example'), 'utf8'), /^LYCEO_ADAPTIVE=$/m)
  })
})

describe('what the planner is asked, for one student', () => {
  test('the request carries the course so far and the student, between the skills and the lecture', async () => {
    const d = await dryRun(student('S3'))
    const at = (text: string) => d.plan.prompt.indexOf(text)
    assert.ok(at('Skills mapped in this lecture:') < at('The course so far:'))
    assert.ok(at('The course so far:') < at('This student ('))
    assert.ok(at('This student (') < at('The lecture:\n'))
    assert.ok(d.plan.prompt.includes(d.adaptive.brief))
  })

  test('it is told the materials set what is covered and are not a script, and what to decide from the evidence', async () => {
    const { system } = (await dryRun(student('S3'), { figures: false })).plan
    assert.match(system, /Plan a written lesson that teaches this lecture to this student/)
    assert.match(system, /Plan every idea the lecture teaches, in its notation, so nothing examinable is left out or changed\. They are not a script/)
    for (const field of ['buildsOn', 'attention', 'attentionWhy', 'confront']) assert.match(system, new RegExp(`  - ${field}: `), field)
    assert.match(system, /Only mistakes quoted below, never one you suppose\./)
    assert.match(system, /"standard" otherwise, including an unanswered or skipped checkpoint/)
    assert.match(system, /A reading or presentation preference is not evidence of ability/)
    assert.match(system, /Brief shortens the path, never the content/)
    assert.match(system, /Reading an earlier lecture is not knowing it/)
    assert.doesNotMatch(system, /- figures: /)
  })

  test('foundations support a complete lecture without treating missing evidence as a deficit', async () => {
    const { system } = (await dryRun(student('S2'))).plan
    assert.match(system, /background essential to understanding this lecture from scratch, or repair an observed prerequisite difficulty/)
    assert.match(system, /Background already taught but not checked gets a brief reminder/)
    assert.match(system, /missing evidence does not justify repeating a whole earlier lesson/)
    assert.match(system, /What their answers confirm is recalled in a sentence where it is used, with no section of its own/)
    assert.match(system, /its reading time by the attention its concepts get/)
  })

  test('the answer’s schema adds, to each concept, what the plan decides for this student', () => {
    const plain = JSON.stringify(z.toJSONSchema(planSchemaAdaptive))
    for (const field of ['"buildsOn"', '"attention"', '"attentionWhy"', '"confront"']) assert.ok(plain.includes(field), field)
    assert.equal(plain.includes('"figure"'), false)
    const withFigures = JSON.stringify(z.toJSONSchema(planSchemaAdaptiveWithFigures))
    for (const field of ['"figure"', '"wanted"', '"figureKinds"']) assert.ok(withFigures.includes(field), field)
    // Every field is required, as a structured answer needs.
    const conceptSchema = (z.toJSONSchema(planSchemaAdaptive) as unknown as { properties: { concepts: { items: { required: string[]; properties: Record<string, unknown> } } } }).properties.concepts.items
    assert.deepEqual([...conceptSchema.required].sort(), Object.keys(conceptSchema.properties).sort())
  })

  test('without the adaptive option the request and its schema are the ones there were', () => {
    assert.equal(planRequest(input).schema, planSchema)
    assert.equal(planRequest({ ...input, figures: true }).schema, planSchemaWithFigures)
    assert.doesNotMatch(planRequest({ ...input, figures: true }).system, /this student|buildsOn|figureKinds/)
  })
})

describe('the plan as it is kept', () => {
  test('a lesson planned for a student is lesson v2.4, and says what it was made from in counts only', async () => {
    const d = await dryRun(student('S2'))
    assert.equal(d.lesson.plan.version, LESSON_V2_4)
    assert.deepEqual(d.lesson.plan.basis, { at: '2026-12-02', earlierLectures: 2, answers: 5, difficulties: 1, confirmed: 1 })
    assert.equal(JSON.stringify(d.lesson.plan.basis).includes('wrong half'), false)
  })

  test('what the planner decided for each concept is kept: what it builds on, its attention and why, the mistakes to take on', async () => {
    const plan = (await dryRun(student('S2'))).lesson.plan
    assert.deepEqual(
      [concept(plan, 'Binary search tree').buildsOn, concept(plan, 'Binary search tree').attention, concept(plan, 'Binary search tree').confront],
      [[101, 103], 'extra', [WRONG_HALF, 'off by one on the middle index']],
    )
    assert.match(concept(plan, 'Binary search tree').attentionWhy ?? '', /established difficulty/)
    assert.deepEqual([concept(plan, 'In-order traversal').attention, concept(plan, 'In-order traversal').confront, concept(plan, 'In-order traversal').attentionWhy], ['standard', undefined, undefined])
    const strong = (await dryRun(student('S1'))).lesson.plan
    assert.deepEqual([concept(strong, 'Binary search tree').attention, concept(strong, 'Binary search tree').attentionWhy], ['brief', 'their answers confirm it'])
  })

  test('a plan cannot suppose a difficulty: a mistake it was not shown, or made only once, is dropped', async () => {
    for (const id of ['S0', 'S3', 'S8']) {
      const d = await dryRun(student(id), { answer: 'overreaching', isolated: ISOLATED })
      const shown = d.adaptive.errors.map((e) => e.tag)
      for (const c of d.lesson.plan.concepts) {
        assert.deepEqual(c.confront ?? [], shown, `${id} ${c.name}`)
        assert.equal(JSON.stringify(c).includes('supposed'), false)
        assert.equal(JSON.stringify(c).includes(ISOLATED), false)
      }
    }
    // The mistake it was shown is kept in the words it was shown in, however the planner copied it.
    assert.deepEqual(concept((await dryRun(student('S3'), { answer: 'overreaching' })).lesson.plan, 'Deleting a key').confront, [WRONG_SUBTREE])
  })

  test('a plan cannot build on what it was not given: a later lecture’s skill, or one that does not exist', async () => {
    const d = await dryRun(student('S7'), { answer: 'overreaching' })
    for (const c of d.lesson.plan.concepts) assert.deepEqual(c.buildsOn, [101])
  })

  test('without evidence there is nothing to decide: reading, or one missed answer, makes nothing brief or extra', async () => {
    for (const id of ['S0', 'S6', 'S7', 'S8']) {
      const d = await dryRun(student(id), { answer: 'overreaching', isolated: ISOLATED })
      assert.deepEqual(d.lesson.plan.concepts.map((c) => c.attention), Array(5).fill('standard'), id)
      assert.deepEqual(d.lesson.plan.concepts.map((c) => c.attentionWhy), Array(5).fill(undefined), id)
    }
    // With something confirmed, brief is the planner's to choose; with a difficulty established, so is extra.
    assert.deepEqual((await dryRun(student('S1'), { answer: 'overreaching' })).lesson.plan.concepts.map((c) => c.attention), Array(5).fill('brief'))
  })

  test('what the lesson covers is the same for every student, whatever the plan decided about them', async () => {
    const control = examinable((await dryRun(COHORT[0])).lesson)
    for (const s of COHORT) {
      assert.deepEqual(examinable((await dryRun(s)).lesson), control, s.id)
      assert.deepEqual(examinable((await dryRun(s, { answer: 'overreaching' })).lesson), control, `${s.id}, overreaching`)
    }
  })

  test('figures: the plan says it has them, which kinds fit the lecture, and which figure it wanted and could not have', async () => {
    const on = (await dryRun(student('S0'))).lesson.plan
    assert.deepEqual([on.figures, on.figureKinds], [true, ['bst_search']])
    assert.deepEqual(concept(on, 'Binary search tree').figure?.type, 'bst_search')
    assert.equal(concept(on, 'Deleting a key').figureWanted, WANTED_FIGURE)
    assert.equal(concept(on, 'Deleting a key').figure, undefined)
    // A kind nobody knows is not one the lecture fits.
    assert.deepEqual((await dryRun(student('S0'), { answer: 'overreaching' })).lesson.plan.figureKinds, ['bst_search'])
    const off = (await dryRun(student('S0'), { figures: false })).lesson.plan
    assert.deepEqual([off.version, off.figures, off.figureKinds, off.concepts.some((c) => c.figure || c.figureWanted)], [LESSON_V2_4, undefined, undefined, false])
  })

  test('a plan that is not made for a student keeps nothing a model says about one', async () => {
    const answer = { ...(await plannerAnswerFor('S3')), figureKinds: ['bst_search'] }
    const plain = keepPlan(answer as unknown as PlanInput, { ...KNOWN, figures: true })
    assert.equal(plain.plan.version, LESSON_V2_3)
    assert.deepEqual([plain.plan.figures, plain.plan.figureKinds, plain.plan.basis], [undefined, undefined, undefined])
    for (const c of plain.plan.concepts) assert.deepEqual([c.attention, c.confront, c.buildsOn, c.figureWanted], [undefined, undefined, undefined, undefined])
    assert.equal(keepPlan(answer as unknown as PlanInput, KNOWN).plan.version, LESSON_V2_2)
  })
})

/** The sensible stand-in answer for a student (the memories are read from their rows). */
async function plannerAnswerFor(id: string) {
  const d = await dryRun(student(id))
  return plannerAnswer(d.memories, d.adaptive, { figures: true })
}

describe('planning a lesson, end to end', () => {
  const run = async (id: string, env: { adaptive?: boolean; figures?: boolean }) => {
    const s = student(id)
    const { db, tables } = memoryDb(rowsOf(s))
    const seen = fakeModels({ openai: [{ text: JSON.stringify(await plannerAnswerFor(id)) }] })
    if (env.adaptive) process.env.LYCEO_ADAPTIVE = 'on'
    if (env.figures) process.env.LYCEO_FIGURES = 'on'
    const logged: Record<string, unknown>[] = []
    console.log = (line: unknown) => {
      try {
        logged.push(JSON.parse(String(line)))
      } catch {
        // Not one of the structured lines.
      }
    }
    const lesson = await ensureLesson(db, s.userId, TARGET.id, undefined, CLOCK)
    return { lesson, seen, tables, logged, s }
  }

  test('flag on: one call, the student and the course in the request, and the plan kept as lesson v2.4', async () => {
    const { lesson, seen, tables, logged } = await run('S3', { adaptive: true, figures: true })
    assert.equal(seen.length, 1)
    assert.match(seen[0].text, /This student \(their own choices, and what their own answers in this course establish/)
    assert.ok(seen[0].text.includes(WRONG_SUBTREE))
    assert.match(seen[0].text, /The course so far: this lecture is L3 of the 4/)
    assert.equal(lesson.plan?.version, LESSON_V2_4)
    assert.deepEqual(concept(lesson.plan!, 'Binary search tree').confront, [WRONG_SUBTREE])
    const kept = tables.material_lessons.find((l) => l.material_id === TARGET.id)!
    assert.equal(kept.prompt_version, LESSON_V2_4)
    assert.equal((kept.plan as LessonPlan).basis?.difficulties, 1)
    // The log says what the plan rested on and decided in counts, and nothing the student answered.
    const line = logged.find((l) => l.event === 'lesson_plan_adaptive')!
    assert.deepEqual([line.earlierLectures, line.answers, line.difficulties, line.extra, line.confront, line.figuresWanted], [2, 4, 1, 1, 1, 1])
    assert.equal(JSON.stringify(logged).includes(WRONG_SUBTREE), false)
  })

  test('flag off: the request has no word about the student, and what the model says about one is not kept', async () => {
    const { lesson, seen } = await run('S3', { figures: true })
    assert.equal(seen.length, 1)
    assert.doesNotMatch(seen[0].text, /This student|The course so far|descends into the wrong subtree/)
    assert.equal(lesson.plan?.version, LESSON_V2_3)
    for (const c of lesson.plan!.concepts) assert.deepEqual([c.attention, c.confront, c.buildsOn], [undefined, undefined, undefined])
  })

  test('the evidence is read by the student’s own local date', async () => {
    const s = student('S1')
    const { db } = memoryDb(rowsOf(s))
    const seen = fakeModels({ openai: [{ text: JSON.stringify(await plannerAnswerFor('S1')) }] })
    process.env.LYCEO_ADAPTIVE = 'on'
    // A month later, what was confirmed is still what their answers established: confirmed, a while ago.
    await ensureLesson(db, s.userId, TARGET.id, undefined, { tz: 'America/New_York', today: '2027-01-05' })
    assert.match(seen[0].text, /Confirmed by their answers \(a brief reminder is enough\)/)
  })

  test('a lesson already planned is returned as it is: turning the flag on plans nothing again', async () => {
    const s = student('S3')
    const { db } = memoryDb(rowsOf(s))
    const seen = fakeModels({ openai: [{ text: JSON.stringify(await plannerAnswerFor('S3')) }] })
    const first = await ensureLesson(db, s.userId, TARGET.id, undefined, CLOCK)
    assert.equal(first.plan?.version, LESSON_V2_2)
    process.env.LYCEO_ADAPTIVE = 'on'
    const again = await ensureLesson(db, s.userId, TARGET.id, undefined, CLOCK)
    assert.equal(seen.length, 1)
    assert.equal(again.plan?.version, LESSON_V2_2)
  })
})
