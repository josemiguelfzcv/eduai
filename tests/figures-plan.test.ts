import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { CANNED_PLANS, controlPlan } from '../bench/figures/canned'
import { CONTROLS, materialById, planInputOf, TAUGHT } from '../bench/figures/materials'
import { FIGURES_PER_SECTION } from '../app/lib/figures/block'
import { FIGURE_TYPES, figureDef } from '../app/lib/figures/registry'
import { figuresEnabled } from '../app/lib/server/figures-flag'
import {
  capFigures,
  keepPlan,
  LESSON_V2_2,
  LESSON_V2_3,
  planRequest,
  planSchema,
  planSchemaWithFigures,
  sectionFigures,
  sectionRequestV2,
  type LessonPlan,
  type PlanInput,
} from '../app/lib/server/prompts-v2'
import { fakeModels, memoryDb } from './helpers/fakes'
import { keptLesson, MATERIAL_ID, seedFor, USER } from './helpers/figure-lessons'
import { promptHashes } from './helpers/prompt-hashes'

// Visual Intelligence, the plan: behind LYCEO_FIGURES a lesson's plan may give a concept one of the figures Lyceo can
// draw, with what it is for. The plan only chooses; nothing here writes a figure. With the flag off, the curriculum
// and schema stay compatible. Teaching instructions can improve independently of the figures feature.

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
  delete process.env.LYCEO_FIGURES
})

const NORMAL = materialById('normal-distribution')
const BST = materialById('binary-search-trees')
const GRADIENT = materialById('the-gradient')
const known = (m: typeof NORMAL) => ({ known: { skillIds: new Set(m.skills.map((s) => s.id)), pages: new Set(m.pages.map((p) => p.n)) }, pageNumbers: m.pages.map((p) => p.n), lectureTitle: m.title })
const keep = (raw: unknown, m: typeof NORMAL, figures: boolean) => keepPlan(raw as PlanInput, { ...known(m), figures })
const figuresOf = (plan: { concepts: { name: string; figure?: { type: string } }[] }) => plan.concepts.flatMap((c) => (c.figure ? [[c.name, c.figure.type]] : []))

describe('LYCEO_FIGURES', () => {
  test('is off unless it says on', () => {
    for (const value of [undefined, '', 'off', '0', 'false', 'no', 'yes', 'enabled', 'On the way'])
      assert.equal(figuresEnabled({ LYCEO_FIGURES: value }), false, `${value}`)
    for (const value of ['on', 'ON', ' on ', '1', 'true', 'True']) assert.equal(figuresEnabled({ LYCEO_FIGURES: value }), true, value)
  })

  test('is documented, and left empty, in .env.example', () => {
    const example = readFileSync(join(process.cwd(), '.env.example'), 'utf8')
    assert.match(example, /^LYCEO_FIGURES=$/m)
  })
})

describe('with the flag off, the curriculum stays compatible', () => {
  test('plan requests and kept curricula retain the historical contract', () => {
    const before = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'prompts-before-figures.json'), 'utf8')) as Record<string, string>
    const now = promptHashes<LessonPlan>({
      planRequest,
      keep: (raw, m) => keep(raw, m, false),
      sectionRequestV2,
      toJSONSchema: (schema) => z.toJSONSchema(schema as z.ZodType),
    })
    assert.equal(Object.keys(before).length, 66, 'six plan requests, three kept plans, and nineteen sections at three depths')
    // Section instructions now separate presentation preference from prior knowledge. Their historical text is not
    // a compatibility requirement; the source curriculum, schema and saved plan still are.
    const plans = (hashes: Record<string, string>) => Object.fromEntries(Object.entries(hashes).filter(([key]) => !key.startsWith('section/')))
    assert.deepEqual(plans(now), plans(before))
  })

  test('omitting figures and explicitly disabling them produce the same section request at every depth', () => {
    const kept = keep(CANNED_PLANS[NORMAL.id], NORMAL, false)
    for (const section of kept.outline) {
      for (const depth of ['low', 'medium', 'high'] as const) {
        const input = {
          lectureTitle: NORMAL.title, outline: kept.outline, plan: kept.plan, sectionId: section.id,
          skillNames: [], written: {}, pages: NORMAL.pages, notes: '', graded: false, depth,
        }
        assert.deepEqual(sectionRequestV2({ ...input, figures: false }), sectionRequestV2(input))
      }
    }
  })

  test('the plan is asked for with the schema it always had, and a figure in the answer is not read', () => {
    const req = planRequest(planInputOf(NORMAL))
    assert.equal(req.schema, planSchema)
    assert.doesNotMatch(req.system, /figure/i)
    assert.equal(planRequest({ ...planInputOf(NORMAL), figures: false }).system, req.system)
    // The hand-written answer carries figures; read with figures off, none of it is kept.
    const kept = keep(CANNED_PLANS[NORMAL.id], NORMAL, false)
    assert.equal(kept.plan.version, LESSON_V2_2)
    assert.ok(kept.plan.concepts.every((c) => !('figure' in c)))
    assert.deepEqual(kept.droppedFigures, [])
    assert.equal(sectionFigures(kept.outline, kept.plan).size, 0)
  })
})

describe('with the flag on, the plan chooses', () => {
  test('the planner is told when a figure earns its place, and offered exactly the registry’s kinds', () => {
    const off = planRequest(planInputOf(NORMAL))
    const on = planRequest({ ...planInputOf(NORMAL), figures: true })
    assert.equal(on.schema, planSchemaWithFigures)
    assert.equal(on.prompt, off.prompt, 'the lecture is sent the same')
    assert.equal(on.maxOutputTokens, off.maxOutputTokens)
    const added = on.system.split('\n').filter((line) => !off.system.split('\n').includes(line))
    assert.equal(added.length, 1 + FIGURE_TYPES.length, 'one bullet, and one line for each kind of figure')
    assert.match(added[0], /^- figures: /)
    assert.match(added[0], /Most concepts need none, and a lesson with no figure at all is fine/)
    assert.match(added[0], /a figure that only decorates, that repeats what a sentence already says, or that shows something other than the concept is worse than none/)
    assert.match(added[0], new RegExp(`at most one for a concept and at most ${FIGURES_PER_SECTION} in one section, and never for the introduction or the closing section`))
    FIGURE_TYPES.forEach((type, i) => assert.equal(added[i + 1], `  - ${type}: ${figureDef(type)!.when}.`))
    // Each line says what the student does with the figure, not only what it shows.
    for (const type of FIGURE_TYPES) assert.match(figureDef(type)!.when, /the student (moves|steps)/)
    assert.ok(on.system.length - off.system.length < 2200, 'about 500 tokens more for the planner')
  })

  test('the answer’s schema asks each concept for a figure: none, or one of the kinds, and what it is for', () => {
    const json = z.toJSONSchema(planSchemaWithFigures) as unknown as { properties: { concepts: { items: { properties: Record<string, { properties?: Record<string, { enum?: string[] }>; required?: string[] }>; required: string[] } } } }
    const concept = json.properties.concepts.items
    assert.ok(concept.required.includes('figure'), 'every field is required, as structured answers need')
    assert.deepEqual(concept.properties.figure.properties!.type.enum, ['none', ...FIGURE_TYPES])
    assert.deepEqual(concept.properties.figure.required, ['type', 'purpose'])
    const plain = z.toJSONSchema(planSchema) as unknown as typeof json
    assert.ok(!('figure' in plain.properties.concepts.items.properties))
  })

  test('each taught lecture keeps a figure only for the concepts its plan gave one', () => {
    const normal = keep(CANNED_PLANS[NORMAL.id], NORMAL, true)
    assert.equal(normal.plan.version, LESSON_V2_3)
    assert.deepEqual(figuresOf(normal.plan), [
      ['The normal distribution', 'normal_distribution'],
      ['The 68-95-99.7 rule', 'normal_distribution'],
    ])
    assert.deepEqual([...sectionFigures(normal.outline, normal.plan)].map(([id, list]) => [id, list.map((f) => f.concept)]), [
      ['s2', ['The normal distribution']],
      ['s3', ['The 68-95-99.7 rule']],
    ])
    const bst = keep(CANNED_PLANS[BST.id], BST, true)
    assert.deepEqual(figuresOf(bst.plan), [['Binary search tree', 'bst_search']])
    assert.deepEqual([...sectionFigures(bst.outline, bst.plan).keys()], ['s3'])
    const gradient = keep(CANNED_PLANS[GRADIENT.id], GRADIENT, true)
    assert.deepEqual(figuresOf(gradient.plan), [['The gradient', 'gradient_field']])
    assert.deepEqual([...sectionFigures(gradient.outline, gradient.plan).keys()], ['s3'])
    // A concept without a figure has no such field at all: most of them.
    for (const kept of [normal, bst, gradient]) {
      assert.deepEqual(kept.droppedFigures, [])
      assert.ok(kept.plan.concepts.filter((c) => !('figure' in c)).length >= kept.plan.concepts.length / 2)
      assert.match(kept.plan.concepts.find((c) => c.figure)!.figure!.purpose, /\w+ \w+ \w+ \w+/)
    }
  })

  test('a lecture no figure fits is planned without any, and is still a lesson planned with figures on', () => {
    for (const m of CONTROLS) {
      const kept = keep(controlPlan(m), m, true)
      assert.equal(kept.plan.version, LESSON_V2_3)
      assert.deepEqual(figuresOf(kept.plan), [])
      assert.equal(sectionFigures(kept.outline, kept.plan).size, 0)
    }
  })

  test('"none", a kind nobody knows, and a kind given without saying what it is for are no figure', () => {
    const raw = structuredClone(CANNED_PLANS[NORMAL.id]) as { concepts: { name: string; figure: unknown }[] }
    raw.concepts[0].figure = { type: 'pie_chart', purpose: 'Show the shares of the probability as slices of a pie.' }
    raw.concepts[1].figure = { type: 'normal_distribution', purpose: 'A figure.' }
    raw.concepts[2].figure = { type: 'none', purpose: 'Not needed here, the algebra says it all in two lines.' }
    raw.concepts[3].figure = null
    const kept = keep(raw, NORMAL, true)
    assert.deepEqual(figuresOf(kept.plan), [])
    assert.equal(kept.plan.version, LESSON_V2_3)
    // Text that isn't a type at all (an object's inherited name, say) is not one either.
    raw.concepts[0].figure = { type: 'constructor', purpose: 'Move the mean and watch the whole curve slide along.' }
    raw.concepts[1].figure = { type: ' normal_distribution ', purpose: 'Move the mean and watch the whole curve slide along.' }
    assert.deepEqual(figuresOf(keep(raw, NORMAL, true).plan), [['The 68-95-99.7 rule', 'normal_distribution']])
  })

  test('a section keeps at most two figures, and the introduction, practice and the closing section none', () => {
    const purpose = 'Move the mean and watch the whole curve slide along the axis.'
    const raw = structuredClone(CANNED_PLANS[NORMAL.id]) as { concepts: { name: string; figure: unknown }[]; sections: { title: string; kind: string; concepts: string[] }[] }
    for (const c of raw.concepts) c.figure = { type: 'normal_distribution', purpose }
    // One section is responsible for three of the concepts; the closing section claims the fourth.
    raw.sections[1].concepts = ['The normal distribution', 'The 68-95-99.7 rule', 'Standardizing a normal variable']
    raw.sections[2].concepts = []
    raw.sections[3].concepts = []
    raw.sections[4].concepts = []
    raw.sections[5].concepts = ['Sums of independent normal variables']
    const kept = keep(raw, NORMAL, true)
    assert.deepEqual(figuresOf(kept.plan).map(([name]) => name), ['The normal distribution', 'The 68-95-99.7 rule'])
    assert.deepEqual(kept.droppedFigures, ['Standardizing a normal variable', 'Sums of independent normal variables'])
    assert.deepEqual([...sectionFigures(kept.outline, kept.plan)].map(([id, list]) => [id, list.length]), [['s2', FIGURES_PER_SECTION]])
    // Dropping is the same whether it is asked once or again.
    assert.deepEqual(capFigures(kept.outline, kept.plan), { plan: kept.plan, dropped: [] })
  })

  test('a concept two sections list gets its figure once, in the first that teaches it', () => {
    const raw = structuredClone(CANNED_PLANS[BST.id]) as { sections: { concepts: string[] }[] }
    raw.sections[3].concepts = ['Height and the cost of a search', 'Binary search tree']
    const kept = keep(raw, BST, true)
    assert.deepEqual([...sectionFigures(kept.outline, kept.plan)].map(([id, list]) => [id, list.map((f) => f.concept)]), [['s3', ['Binary search tree']]])
  })

  test('a lesson planned before figures has none to write, whatever its plan is made to say', () => {
    const old = keptLesson(BST, false)
    const tampered = { ...old.plan, concepts: old.plan.concepts.map((c) => ({ ...c, figure: { type: 'bst_search' as const, purpose: 'Step through a search one comparison at a time.' } })) }
    assert.equal(tampered.version, LESSON_V2_2)
    assert.equal(sectionFigures(old.outline, tampered).size, 0)
    assert.equal(sectionFigures(old.outline, null).size, 0)
  })
})

describe('planning a lesson, end to end', () => {
  const reply = (m: typeof NORMAL) => ({ text: JSON.stringify(CANNED_PLANS[m.id]) })

  test('flag on: one call, the figures bullet in the request, and the plan kept as lesson v2.3 with its figures', async () => {
    process.env.LYCEO_FIGURES = 'on'
    const logged: string[] = []
    console.log = (line: unknown) => void logged.push(String(line))
    const { ensureLesson } = await import('../app/lib/server/lessons')
    for (const m of TAUGHT) {
      const { db, tables } = memoryDb(seedFor(m))
      const seen = fakeModels({ openai: [reply(m)] })
      const lesson = await ensureLesson(db, USER, MATERIAL_ID)
      assert.equal(seen.length, 1, 'choosing figures costs no call of its own')
      assert.equal(seen[0].body.model, 'gpt-6.2-sol')
      assert.match(seen[0].text, /- figures: Lyceo can draw a few kinds of interactive figure/)
      assert.match(seen[0].text, /"figure":\{"type":"object"/, 'the answer’s schema asks for the figure')
      const row = tables.material_lessons[0]
      assert.equal(row.prompt_version, LESSON_V2_3)
      assert.deepEqual(row.plan, lesson.plan)
      assert.deepEqual(figuresOf(lesson.plan!), figuresOf(keptLesson(m, true).plan))
      assert.equal(sectionFigures(lesson.outline, lesson.plan).size >= 1, true)
    }
    const events = logged.filter((l) => l.includes('"lesson_plan_figures"')).map((l) => JSON.parse(l))
    assert.deepEqual(events.map((e) => e.figures), [['normal_distribution', 'normal_distribution'], ['bst_search'], ['gradient_field']])
    assert.ok(events.every((e) => e.material === MATERIAL_ID && e.dropped === 0 && Object.keys(e).length === 5), 'counts and kinds only: nothing of the lecture or the student')
  })

  test('flag off: the request has no word about figures, and a figure the model sends anyway is not kept', async () => {
    const logged: string[] = []
    console.log = (line: unknown) => void logged.push(String(line))
    const { ensureLesson } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seedFor(NORMAL))
    const seen = fakeModels({ openai: [reply(NORMAL)] })
    const lesson = await ensureLesson(db, USER, MATERIAL_ID)
    assert.equal(seen.length, 1)
    assert.doesNotMatch(seen[0].text, /figure/i)
    assert.equal(tables.material_lessons[0].prompt_version, LESSON_V2_2)
    assert.ok(lesson.plan!.concepts.every((c) => !('figure' in c)))
    assert.deepEqual(lesson.plan, keptLesson(NORMAL, false).plan)
    assert.equal(logged.filter((l) => l.includes('lesson_plan_figures')).length, 0)
  })

  test('a lesson already planned is returned as it is: turning the flag on plans nothing again', async () => {
    process.env.LYCEO_FIGURES = 'on'
    const { ensureLesson } = await import('../app/lib/server/lessons')
    const before = keptLesson(GRADIENT, false)
    const { db, tables } = memoryDb(seedFor(GRADIENT, { lesson: before }))
    const seen = fakeModels({ openai: [reply(GRADIENT)] })
    const lesson = await ensureLesson(db, USER, MATERIAL_ID)
    assert.equal(seen.length, 0, 'no model call')
    assert.deepEqual(lesson.plan, before.plan)
    assert.equal(lesson.plan!.version, LESSON_V2_2)
    assert.deepEqual(tables.material_lessons[0].plan, before.plan)
  })
})
