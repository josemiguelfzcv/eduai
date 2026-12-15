import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { FIGURE_SECTIONS } from '../bench/figures/canned'
import { FIGURES_PER_SECTION } from '../app/lib/figures/block'
import { figureDef } from '../app/lib/figures/registry'
import { checkSection, drawnFigures, repairSection } from '../app/lib/lesson-checks'
import { writeSection } from '../app/lib/server/lessons'
import { expectationOf, hasFigures, openFigureKinds, plannedFigures, sectionRequestV2, type LessonPlan } from '../app/lib/server/prompts-v2'
import { parseSection } from '../app/lib/written-lesson'
import { TWO_COSTS, TWO_COSTS_TITLE, WANTED_FIGURE } from '../bench/adaptive/canned'
import { CLOCK, student } from '../bench/adaptive/cohort'
import { TARGET } from '../bench/adaptive/course'
import { dryRun, type Dry } from '../bench/adaptive/harness'
import { rowsOf } from '../bench/adaptive/rows'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// Visual Intelligence in a lesson planned for a student. The plan no longer holds a figure back because the text
// could say the same; it says which kinds fit the lecture at all; and a section may add one of those kinds where its
// own explanation calls for it. The regression case is the real lesson's section "One Set of Keys, Two Search Costs":
// two insertion orders set side by side, which the search figure shows, in a section the plan gave no figure.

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

const PAGES = TARGET.pages.map((p) => p.n)
const twoCosts = (d: Dry) => d.sections.find((s) => s.title === TWO_COSTS_TITLE)!
const whole = (r: { system: string; prompt: string }) => `${r.system}\n${r.prompt}`
/** The same lesson as one planned with figures before the engine: its sections write the figures their plan gives, and no others. */
const asV23 = (plan: LessonPlan): LessonPlan => ({ ...plan, version: 'lesson-v2.3' })

describe('the plan', () => {
  test('a figure is given wherever it lets the student see or try the concept, and not held back because words could say it', async () => {
    const { system } = (await dryRun(student('S3'))).plan
    assert.match(system, /- figures: /)
    assert.match(system, /A figure the student can test a prediction on teaches what a paragraph can only describe, so don't hold one back because the text could say it too/)
    assert.match(system, /where this student has an established mistake a figure could put to the test, that is where one matters most/)
    assert.match(system, /how two cases compare/)
    // What the plan made for nobody in particular still says, and this one no longer does.
    assert.doesNotMatch(system, /Most concepts need none/)
    assert.match(system, new RegExp(`at most ${FIGURES_PER_SECTION} in one section, and never for the introduction or the closing section`))
  })

  test('it says which kinds fit the lecture, and which figure it wanted that Lyceo cannot draw', async () => {
    const d = await dryRun(student('S0'))
    assert.match(d.plan.system, /In figureKinds, list the kinds that show something this lecture teaches: a section may use one of them where its explanation calls for it/)
    assert.match(d.plan.system, /say in "wanted" the figure you would want: nothing is drawn, and it is recorded to decide which kinds to build next/)
    assert.deepEqual(d.lesson.plan.figureKinds, ['bst_search'])
    assert.deepEqual(d.lesson.plan.concepts.filter((c) => c.figureWanted).map((c) => [c.name, c.figureWanted]), [['Deleting a key', WANTED_FIGURE]])
    assert.equal(hasFigures(d.lesson.plan), true)
    assert.equal(hasFigures((await dryRun(student('S0'), { figures: false })).lesson.plan), false)
  })
})

describe('the regression case: "One Set of Keys, Two Search Costs"', () => {
  test('the plan gives the section no figure, as in the real lesson', async () => {
    const d = await dryRun(student('S0'))
    const section = d.lesson.outline.find((s) => s.title === TWO_COSTS_TITLE)!
    assert.deepEqual(section.concepts, ['Height and the cost of a search'])
    assert.deepEqual(plannedFigures(d.lesson.outline, d.lesson.plan, section.id, true), [])
  })

  test('before: the section is told nothing about figures, and one it writes anyway is a figure the plan didn’t give it', async () => {
    const d = await dryRun(student('S0'))
    const section = d.lesson.outline.find((s) => s.title === TWO_COSTS_TITLE)!
    const plan = asV23(d.lesson.plan)
    const req = sectionRequestV2({ lectureTitle: TARGET.title, outline: d.lesson.outline, plan, sectionId: section.id, skillNames: [], written: {}, pages: TARGET.pages, notes: '', graded: false, depth: 'medium', figures: true })
    assert.doesNotMatch(whole(req), /bst_search|:::figure/)
    assert.deepEqual(openFigureKinds(d.lesson.outline, plan, section.id, true), [])
    const expect = expectationOf(section, plan, PAGES, [])
    const checked = checkSection(repairSection(TWO_COSTS, section.title), expect)
    assert.equal(checked.ok, true)
    assert.deepEqual(checked.warnings.filter((w) => w.code.startsWith('figure-')).map((w) => w.code), ['figure-unplanned'])
  })

  test('now: the section is offered the kind that fits, with how to write it, and may add one where its explanation calls for it', async () => {
    const s = twoCosts(await dryRun(student('S0')))
    assert.deepEqual(s.expect.openFigures, ['bst_search'])
    const text = whole(s.request)
    assert.match(text, /The plan gives this section no figure of its own\. Still, if your explanation reaches something that a bst_search figure shows better than words can \(two cases set side by side, a procedure advancing step by step, a result changing as a value moves\), you may add one, under the same rules\. Add none that would only decorate\./)
    assert.ok(text.includes(figureDef('bst_search')!.guide))
    assert.match(text, /Only the kinds specified below, and never more than 2 in a section\./)
    // The rules a planned figure is written by are the rules an added one is written by.
    assert.match(text, /Invite a prediction or comparison when it helps, without requiring an interaction to continue\./)
    assert.match(text, /a clear static comparison can also earn its place/)
    assert.match(text, /The explanation must stand without the figure/)
  })

  test('now: the section written with the two insertion orders side by side is kept, its figure drawn, and nothing is out of place', async () => {
    const s = twoCosts(await dryRun(student('S0')))
    const content = repairSection(TWO_COSTS, s.title, s.expect)
    const checked = checkSection(content, s.expect)
    assert.deepEqual([checked.ok, checked.errors], [true, []])
    assert.deepEqual(checked.warnings.filter((w) => w.code.startsWith('figure-')), [])
    const drawn = drawnFigures(parseSection(s.id, content))
    assert.deepEqual(drawn.map((f) => f.spec.type), ['bst_search'])
    const spec = drawn[0].spec
    assert.deepEqual(spec.type === 'bst_search' ? [spec.keys, spec.compare, spec.controls] : null, [[50, 30, 70, 20, 40, 60, 80], [20, 30, 40, 50, 60, 70, 80], ['target', 'order']])
  })

  test('written end to end with the flags on: one call, the offer in the request, the figure kept', async () => {
    const st = student('S0')
    const d = await dryRun(st)
    const rows = rowsOf(st)
    rows.material_lessons.push({ id: 107, user_id: st.userId, material_id: TARGET.id, outline: d.lesson.outline, plan: d.lesson.plan, current_section: null, completed_sections: [], position: null, opened_at: '2026-12-01T10:00:00Z', depth: 'medium' })
    rows.lesson_sections = ['s1', 's2', 's3'].map((id) => ({ lesson_id: 107, section_id: id, user_id: st.userId, content: id === 's3' ? FIGURE_SECTIONS['binary-search-trees']['The ordering rule, and the search it allows'] : `Section ${id}.`, status: 'complete', attempts: 1, problems: [], depth: 'medium' }))
    const { db, tables } = memoryDb(rows)
    process.env.LYCEO_ADAPTIVE = 'on'
    process.env.LYCEO_FIGURES = 'on'
    const logged: Record<string, unknown>[] = []
    console.log = (line: unknown) => {
      try {
        logged.push(JSON.parse(String(line)))
      } catch {
        // Not one of the structured lines.
      }
    }
    const seen = fakeModels({ openai: [{ text: TWO_COSTS }] })
    const out = await events(await writeSection(db, st.userId, TARGET.id, 's4', CLOCK))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen.length, 1)
    assert.match(seen[0].text, /you may add one, under the same rules/)
    const kept = tables.lesson_sections.find((r) => r.section_id === 's4')!
    assert.equal(kept.status, 'complete')
    assert.match(String(kept.content), /:::figure\n\{\n  "type": "bst_search"/)
    assert.deepEqual((kept.problems as { code: string }[]).filter((p) => p.code.startsWith('figure-')), [])
    const line = logged.find((l) => l.event === 'lesson_section_figures')!
    assert.deepEqual([line.planned, line.open, line.drawn, line.invalid], [[], ['bst_search'], ['bst_search'], 0])
  })
})

describe('what a section may add, and what it may not', () => {
  test('only teaching sections with room for a figure are offered one: not the introduction, the closing section, or a full section', async () => {
    const d = await dryRun(student('S0'))
    const open = (id: string, plan = d.lesson.plan) => openFigureKinds(d.lesson.outline, plan, id, true)
    assert.deepEqual(d.lesson.outline.map((s) => [s.kind, open(s.id)]), [
      ['introduction', []],
      ['foundations', ['bst_search']],
      ['concept', ['bst_search']],
      ['concept', ['bst_search']],
      ['concept', ['bst_search']],
      ['summary', []],
    ])
    // A section whose plan already gives it as many figures as a section draws is offered no more.
    const full: LessonPlan = { ...d.lesson.plan, concepts: d.lesson.plan.concepts.map((c) => (['In-order traversal', 'Deleting a key'].includes(c.name) ? { ...c, figure: { type: 'bst_search', purpose: 'Step through it and see what happens.' } } : c)) }
    assert.deepEqual(open('s5', full), [])
    // With figures off now, or in a lesson planned without them, nothing is offered.
    assert.deepEqual(openFigureKinds(d.lesson.outline, d.lesson.plan, 's4', false), [])
    assert.deepEqual(openFigureKinds(d.lesson.outline, { ...d.lesson.plan, figures: undefined, figureKinds: undefined }, 's4', true), [])
  })

  test('a section with a planned figure may add one more of a fitting kind, and is told so after what the plan gives it', async () => {
    const d = await dryRun(student('S0'))
    const text = whole(d.sections[2].request)
    assert.match(text, /The plan gives this section a figure for the student to work with their own hands .* Beyond that, if your explanation reaches something that a bst_search figure shows better than words can/)
    assert.match(d.sections[2].request.prompt, /Its interactive figure \(bst_search\): Step through a search one comparison at a time/)
  })

  test('a figure of a kind the lecture does not fit is still one the plan didn’t give', async () => {
    const s = twoCosts(await dryRun(student('S0')))
    const other = TWO_COSTS.replace(/:::figure\n[\s\S]*?\n:::/, ':::figure\n{"type":"normal_distribution","v":1,"title":"A curve","goal":"See the curve.","look":"Move the mean.","mean":0,"sd":1,"interval":[-1,1],"controls":["mean"]}\n:::')
    const checked = checkSection(repairSection(other, s.title, s.expect), s.expect)
    assert.equal(checked.ok, true)
    assert.ok(checked.warnings.some((w) => w.code === 'figure-unplanned' || w.code === 'figure-invalid'))
  })

  test('a figure that cannot be drawn still never costs the student the section', async () => {
    const s = twoCosts(await dryRun(student('S0')))
    const broken = TWO_COSTS.replace('"target": 80,', '"target": 80')
    const checked = checkSection(repairSection(broken, s.title, s.expect), s.expect)
    assert.equal(checked.ok, true)
    assert.ok(checked.warnings.some((w) => w.code === 'figure-invalid'))
  })

  test('sections with no kind to add are told what they always were', async () => {
    const d = await dryRun(student('S0'))
    assert.doesNotMatch(whole(d.sections[0].request), /Interactive figure/)
    assert.doesNotMatch(whole(d.sections[5].request), /you may add one/)
    // In a lesson planned without figures nothing about figures reaches any section.
    for (const sec of (await dryRun(student('S0'), { figures: false })).sections) assert.doesNotMatch(whole(sec.request), /Interactive figure|bst_search/, sec.id)
  })
})
