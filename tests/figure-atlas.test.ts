import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { ATLAS, ATLAS_SUBJECTS, atlasModel, Scene, type Mark } from '../app/lib/figures/atlas'
import { atlas3d, atlasSpec } from '../app/lib/figures/atlas3d'
import { figureClaims } from '../app/lib/figures/claims'
import { usualHeight } from '../app/lib/figures/heights'
import { clampFigureState, describeFigure, FIGURES, initialFigureState, readFigure } from '../app/lib/figures/registry'
import { figureMoves } from '../app/lib/lesson-checks'
import { FIGURE_SECTIONS } from '../bench/figures/canned'
import { materialById } from '../bench/figures/materials'
import { figureSummary, repairSection } from '../app/lib/lesson-checks'
import { planRequest, sectionRequestV2 } from '../app/lib/server/prompts-v2'
import { events, fakeModels, memoryDb } from './helpers/fakes'
import { CLOCK, done, keptLesson, MATERIAL_ID, seedFor, USER } from './helpers/figure-lessons'
import { cannedSection, NOTES } from './helpers/prompt-hashes'

// The 3D catalog: models a lesson shows by name. What is counted here is what can really be opened and used: every
// model is drawn at each of its steps, and a specification can name nothing that is not in the list.

const all = Object.values(ATLAS).flat()
const marksOf = (id: string, step: number): Mark[] => {
  const scene = new Scene()
  atlasModel(id)!.draw(scene, step)
  return scene.marks
}
const spec = (change: Record<string, unknown> = {}) =>
  JSON.stringify({ type: 'atlas_3d', v: 1, title: 'Energy on a track', goal: 'Follow where the energy goes.', model: 'energy-track', ...change })
const problemOf = (raw: string) => {
  const read = readFigure(raw)
  return read.ok ? 'ok' : `${read.problem}: ${read.message}`
}

describe('the 3D catalog', () => {
  test('holds twenty models for each of seven subjects', () => {
    assert.deepEqual(ATLAS_SUBJECTS, ['History', 'Mathematics', 'Physics', 'Computer Science', 'Chemistry', 'Art', 'Statistics'])
    for (const subject of ATLAS_SUBJECTS) assert.equal(ATLAS[subject].length, 20, subject)
    assert.equal(all.length, 140)
  })

  test('names each model once, with a title, a question and one sentence for each of its three steps', () => {
    assert.equal(new Set(all.map((m) => m.id)).size, all.length)
    for (const m of all) {
      assert.match(m.id, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, m.id)
      assert.ok(m.id.length <= 48, m.id)
      assert.ok(m.title.trim().length > 0 && m.title.length <= 80, `${m.id}: a title a figure can carry`)
      assert.ok(m.question.trim().length > 0 && m.question.length <= 200, `${m.id}: a question a figure can carry as its goal`)
      assert.equal(m.notes.length, 3, m.id)
      for (const note of m.notes) assert.ok(note.trim().length > 10, `${m.id}: ${note}`)
      assert.equal(atlasModel(m.id), m)
    }
    assert.equal(atlasModel('rocket'), undefined)
    assert.equal(atlasModel('constructor'), undefined)
  })

  test('draws every model at every step: something to see, every point a real place', () => {
    let drawn = 0
    for (const m of all)
      for (const step of [0, 1, 2]) {
        const marks = marksOf(m.id, step)
        assert.ok(marks.length > 0, `${m.id} step ${step} draws nothing`)
        for (const mark of marks) {
          const points = 'points' in mark ? mark.points : [mark.at]
          for (const point of points) {
            assert.equal(point.length, 3, `${m.id} step ${step}`)
            assert.ok(point.every((n) => Number.isFinite(n) && Math.abs(n) < 50), `${m.id} step ${step}: ${JSON.stringify(point)}`)
          }
          assert.match(mark.color, /^#[0-9a-f]{6}$/, `${m.id}: a colour the drawing can shade`)
          if (mark.kind === 'label') assert.ok(mark.text.length > 0 && mark.text.length <= 40, `${m.id}: ${mark.text}`)
          if (mark.kind === 'ball') assert.ok(mark.radius > 0, m.id)
        }
        drawn++
      }
    assert.equal(drawn, 420)
  })

  test('draws the same thing every time, and something different as the steps go', () => {
    for (const m of all) {
      assert.deepEqual(marksOf(m.id, 1), marksOf(m.id, 1), m.id)
      const steps = [0, 1, 2].map((step) => JSON.stringify(marksOf(m.id, step)))
      assert.ok(new Set(steps).size > 1, `${m.id}: its steps all look the same`)
    }
  })
})

describe('a catalog model as a figure', () => {
  test('is one of the kinds a lesson may show, and names a model of the list or is not a figure', () => {
    assert.equal(FIGURES.atlas_3d, atlas3d)
    const read = readFigure(spec())
    assert.ok(read.ok)
    assert.equal(problemOf(spec({ model: 'rocket' })), 'invalid: Choose a listed 3D model.')
    assert.equal(problemOf(spec({ model: 'constructor' })), 'invalid: Choose a listed 3D model.')
    assert.match(problemOf(spec({ model: 'x'.repeat(49) })), /^invalid: model/)
    assert.match(problemOf(spec({ model: 7 })), /^invalid: model/)
    // Nothing but the model's name can be said: no parameters, no drawing instructions.
    assert.match(problemOf(spec({ draw: 'scene.box(0,0,0,1,1,1)' })), /^invalid/)
    assert.match(problemOf(spec({ height: 3 })), /^invalid/)
    for (const m of all) assert.equal(problemOf(JSON.stringify(atlasSpec(m.id))), 'ok', m.id)
    assert.throws(() => atlasSpec('rocket'), /Unknown 3D model: rocket/)
  })

  test('opens on its first step, and brings whatever arrives back inside what a camera can do', () => {
    const read = readFigure(spec())
    assert.ok(read.ok)
    assert.deepEqual(initialFigureState(read.spec), { step: 0, yaw: -24, pitch: 21, zoom: 100 })
    assert.deepEqual(clampFigureState(read.spec, { step: 2, yaw: 200, pitch: 120, zoom: 400 }), { step: 2, yaw: -160, pitch: 85, zoom: 150 })
    assert.deepEqual(clampFigureState(read.spec, { step: 3, yaw: -200.4, pitch: -200, zoom: 10 }), { step: 0, yaw: 160, pitch: -80, zoom: 70 })
    assert.deepEqual(clampFigureState(read.spec, { step: 1.5, yaw: NaN, pitch: 'up', zoom: null }), { step: 0, yaw: -24, pitch: 21, zoom: 100 })
    for (const junk of [null, undefined, 'turn', 7, [], [1, 2], { __proto__: { step: 2 } }])
      assert.deepEqual(clampFigureState(read.spec, junk), { step: 0, yaw: -24, pitch: 21, zoom: 100 })
  })

  test('says in words what the student is looking at, from the catalog’s own sentences', () => {
    const read = readFigure(spec())
    assert.ok(read.ok)
    const m = atlasModel('energy-track')!
    assert.equal(describeFigure(read.spec, { step: 1, yaw: 30, pitch: 10, zoom: 120 }), `${m.title}. Step 2 of 3. ${m.notes[1]} View rotation 30°, elevation 10°, zoom 120%.`)
    // A state from outside is clamped before anything is said from it.
    assert.match(describeFigure(read.spec, { step: 9, yaw: 9999 }), /Step 1 of 3\./)
  })

  test('gives the student something to do, states no number of its own, and has a height held for it', () => {
    const read = readFigure(spec())
    assert.ok(read.ok)
    assert.equal(figureMoves(read.spec), true)
    assert.deepEqual(atlas3d.facts(read.spec as never), [])
    assert.deepEqual(figureClaims(read.spec, { prose: 'The cart has 12 J at the top.', formulas: [] } as never), [])
    assert.ok(usualHeight('atlas_3d', 456) > usualHeight('atlas_3d', 900))
    assert.ok(usualHeight('atlas_3d', 900) >= 500)
  })

  test('tells a lesson’s writer which models there are, by subject, and to invent nothing', () => {
    for (const subject of ATLAS_SUBJECTS) assert.ok(atlas3d.guide.includes(`${subject}: ${ATLAS[subject].map((m) => m.id).join(', ')}`), subject)
    assert.match(atlas3d.guide, /never write invented parameters or computed values into the specification/)
    assert.match(atlas3d.guide, /If it does not fit, omit it\./)
    assert.match(atlas3d.when, /the student moves the viewpoint and steps through a catalog model/)
    // The example in the guide is itself a figure.
    const example = /^\{"type":"atlas_3d".*\}$/m.exec(atlas3d.guide)?.[0]
    assert.ok(example)
    assert.equal(problemOf(example), 'ok')
  })
})

// ---- from a lesson's plan to the kept section, with a canned answer in place of a model ----

describe('a catalog model in a lesson that is being written', () => {
  process.env.ANTHROPIC_API_KEY = 'test-key'
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.LYCEO_USAGE_LOG = 'off'
  delete process.env.LYCEO_SERVER_DATABASE_URL
  const realFetch = globalThis.fetch
  const realLog = console.log
  const realWarn = console.warn
  beforeEach(() => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_AI_FALLBACK = 'none'
  })
  afterEach(() => {
    globalThis.fetch = realFetch
    console.log = realLog
    console.warn = realWarn
    delete process.env.LYCEO_AI_ROUTING
    delete process.env.LYCEO_AI_FALLBACK
    delete process.env.LYCEO_FIGURES
  })

  // The lecture on binary search trees, its plan giving one section a figure: here, a model of the catalog.
  const m = materialById('binary-search-trees')
  const base = keptLesson(m, true)
  const title = Object.keys(FIGURE_SECTIONS[m.id])[0]
  const section = base.outline.find((s) => s.title === title)!
  const lesson = {
    outline: base.outline,
    plan: {
      ...base.plan,
      concepts: base.plan.concepts.map((c) => (c.figure ? { ...c, figure: { type: 'atlas_3d' as const, purpose: 'Step through a search path and see each comparison rule out a subtree.' } } : c)),
    },
  }
  const block = (model: string) => `:::figure\n${JSON.stringify({ type: 'atlas_3d', v: 1, title: 'A search path in a tree', goal: 'See which branch each comparison rules out.', look: 'Predict the second node before stepping.', model })}\n:::`
  const withModel = (model: string) => FIGURE_SECTIONS[m.id][title].replace(/:::figure\n[\s\S]*?\n:::/, block(model))
  const written = () => {
    const out: Record<string, string> = {}
    for (const s of lesson.outline) {
      if (s.id === section.id) break
      out[s.id] = repairSection(cannedSection(m, s, base.plan), s.title)
    }
    return out
  }
  const rows = () => seedFor(m, { lesson, sections: Object.entries(written()).map(([id, content]) => done(id, content)) })

  test('with figures on, the planner is offered the catalog in one line; with them off, not a word', () => {
    const input = { lectureTitle: m.title, pages: m.pages, skills: m.skills, notes: NOTES, graded: false }
    const on = planRequest({ ...input, figures: true } as never)
    assert.ok(on.system.includes(`  - atlas_3d: ${atlas3d.when}.`))
    assert.doesNotMatch(planRequest(input as never).system, /atlas_3d/)
  })

  test('the section the plan gives a model is told which models there are, and no other kind’s specification', () => {
    const request = sectionRequestV2({
      lectureTitle: m.title,
      outline: lesson.outline,
      plan: lesson.plan,
      sectionId: section.id,
      skillNames: m.skills.filter((k) => section.skillIds.includes(k.id)).map((k) => k.name),
      written: written(),
      pages: m.pages,
      notes: NOTES,
      graded: false,
      depth: 'medium',
      figures: true,
    })
    assert.ok(request.system.includes(atlas3d.guide))
    assert.match(request.system, /Computer Science: queue, bfs, binary-interval, stack, linked-list, heap, bst-path/)
    for (const other of ['normal_distribution', 'bst_search', 'gradient_field']) assert.ok(!request.system.includes(`{"type":"${other}"`), other)
  })

  test('one call: the section is kept with its model, ready to draw', async () => {
    process.env.LYCEO_FIGURES = 'on'
    const logged: string[] = []
    console.log = (line: unknown) => void logged.push(String(line))
    const { writeSection } = await import('../app/lib/server/lessons')
    const text = withModel('bst-path')
    const { db, tables } = memoryDb(rows())
    const seen = fakeModels({ openai: [{ text }] })
    const out = await events(await writeSection(db, USER, MATERIAL_ID, section.id, CLOCK))
    assert.equal(seen.length, 1, 'a figure costs no call of its own')
    assert.match(seen[0].text, /Allowed model IDs by subject:/)
    assert.deepEqual(out.at(-1), { type: 'complete', content: text.trim() })
    const row = tables.lesson_sections.find((r) => r.section_id === section.id)!
    assert.equal(row.status, 'complete')
    assert.equal(row.attempts, 1)
    assert.deepEqual(row.problems, [])
    assert.deepEqual(figureSummary(String(row.content)).drawn, ['atlas_3d'])
    const log = logged.filter((l) => l.includes('"lesson_section_figures"')).map((l) => JSON.parse(l))
    assert.deepEqual(log.map((l) => [l.status, l.planned, l.drawn, l.invalid]), [['complete', ['atlas_3d'], ['atlas_3d'], 0]])
  })

  test('a model that is not in the catalog: the explanation is kept, the figure is not drawn, and nothing is rewritten', async () => {
    process.env.LYCEO_FIGURES = 'on'
    console.log = () => {}
    console.warn = () => {}
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(rows())
    const seen = fakeModels({ openai: [{ text: withModel('red-black-rotation') }] })
    await events(await writeSection(db, USER, MATERIAL_ID, section.id, CLOCK))
    assert.equal(seen.length, 1)
    const row = tables.lesson_sections.find((r) => r.section_id === section.id)!
    assert.equal(row.status, 'complete')
    assert.equal(row.attempts, 1)
    // The figure's problem is a warning on the kept section, never a reason to fail it; the page draws the quiet
    // line where the figure would have been (tests/ui/figure-library.test.tsx).
    const problems = row.problems as { code: string; level: string }[]
    assert.deepEqual([...new Set(problems.map((p) => p.level))], ['warning'])
    assert.ok(problems.some((p) => p.code === 'figure-invalid'))
    assert.deepEqual(figureSummary(String(row.content)).drawn, [])
    const kept = readFigure(/:::figure\n([\s\S]*?)\n:::/.exec(String(row.content))![1])
    assert.ok(!kept.ok)
    assert.equal(kept.message, 'Choose a listed 3D model.')
  })
})
