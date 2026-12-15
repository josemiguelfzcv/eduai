import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { FIGURE_SECTIONS } from '../bench/figures/canned'
import { materialById, TAUGHT, type FigureMaterial } from '../bench/figures/materials'
import { FIGURES_PER_SECTION } from '../app/lib/figures/block'
import { FIGURE_TYPES, figureDef, type FigureType } from '../app/lib/figures/registry'
import { checkSection, drawnFigures, figureSummary, repairSection } from '../app/lib/lesson-checks'
import { digestOf, expectationOf, plannedFigures, sectionRequestV2, type LessonPlan } from '../app/lib/server/prompts-v2'
import { writeCheckedSection, type SectionOutcome } from '../app/lib/server/section-writer'
import type { StreamEvent } from '../app/lib/stream-events'
import { containFigures, figuresOf, parseSection, setAsideFigures, UNREADABLE_FIGURE_TYPE, type Block, type OutlineSection } from '../app/lib/written-lesson'
import { events, fakeModels, memoryDb } from './helpers/fakes'
import { BROKEN_FIGURES, CLOCK, damaged, done, figureLines, keptLesson, LOOSE_FIGURES, MATERIAL_ID, seeded, seedFor, USER, withCaptionInside } from './helpers/figure-lessons'
import { cannedSection, NOTES, withoutFigureBlocks } from './helpers/prompt-hashes'

// Visual Intelligence, the sections: a section the plan gives a figure is told how to write it, and what it writes
// is checked. A malformed visual can be set aside while keeping the explanation. A verified numerical conflict
// between a drawable figure and its explanation must be corrected before the section is marked complete.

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

const NORMAL = materialById('normal-distribution')
type Lesson = { outline: OutlineSection[]; plan: LessonPlan }

/** The sections of a lesson as the hand-written answers give them, repaired as a kept section is. */
function writtenUpTo(m: FigureMaterial, lesson: Lesson, sectionId: string, o: { figures?: boolean } = {}) {
  const written: Record<string, string> = {}
  for (const s of lesson.outline) {
    if (s.id === sectionId) break
    const text = cannedSection(m, s, lesson.plan)
    written[s.id] = repairSection(o.figures === false ? withoutFigureBlocks(text) : text, s.title)
  }
  return written
}
const request = (m: FigureMaterial, lesson: Lesson, sectionId: string, o: { figures?: boolean; written?: Record<string, string> } = {}) => {
  const section = lesson.outline.find((s) => s.id === sectionId)!
  return sectionRequestV2({
    lectureTitle: m.title,
    outline: lesson.outline,
    plan: lesson.plan,
    sectionId,
    skillNames: m.skills.filter((k) => section.skillIds.includes(k.id)).map((k) => k.name),
    written: o.written ?? writtenUpTo(m, lesson, sectionId),
    pages: m.pages,
    notes: NOTES,
    graded: false,
    depth: 'medium',
    ...(o.figures === undefined ? {} : { figures: o.figures }),
  })
}
const expectFor = (m: FigureMaterial, lesson: Lesson, sectionId: string, figures = true) => {
  const section = lesson.outline.find((s) => s.id === sectionId)!
  return expectationOf(section, lesson.plan, m.pages.map((p) => p.n), plannedFigures(lesson.outline, lesson.plan, sectionId, figures)?.map((p) => p.figure))
}
/** The sections the hand-written answers give a figure, with the lecture and the lesson they belong to. */
const FIGURE_CASES = TAUGHT.flatMap((m) => {
  const lesson = keptLesson(m, true)
  return lesson.outline.filter((s) => FIGURE_SECTIONS[m.id]?.[s.title]).map((s) => ({ m, lesson, section: s, text: FIGURE_SECTIONS[m.id][s.title] }))
})
const prose = (blocks: Block[]): string[] =>
  blocks.flatMap((b) => (b.type === 'paragraph' ? [b.text] : b.type === 'list' ? b.items : b.type === 'box' ? [b.title ?? '', ...prose(b.blocks), ...(b.aside ? prose([b.aside]) : [])] : []))
/** Text of a specification shown to the student as if it were the lesson. */
const SPILLED = /"(type|v|title|goal|look|controls|keys|mean|sd|function|view|point)"\s*:|^\s*[{}\[\]],?\s*$/

describe('the request for a section the plan gives a figure', () => {
  test('there are four such sections in the three lectures, one or two for each subject', () => {
    assert.deepEqual(
      FIGURE_CASES.map((c) => [c.m.subject, c.section.id, plannedFigures(c.lesson.outline, c.lesson.plan, c.section.id, true)!.map((p) => p.figure.type)]),
      [
        ['Probability', 's2', ['normal_distribution']],
        ['Probability', 's3', ['normal_distribution']],
        ['Computer Science', 's3', ['bst_search']],
        ['Multivariable Calculus', 's3', ['gradient_field']],
      ],
    )
  })

  test('it says how a figure teaches, gives the format, and the specification of the planned kind only', () => {
    for (const { m, lesson, section } of FIGURE_CASES) {
      const off = request(m, lesson, section.id, { figures: false })
      const on = request(m, lesson, section.id, { figures: true })
      const type = plannedFigures(lesson.outline, lesson.plan, section.id, true)![0].figure.type
      assert.equal(on.maxOutputTokens, off.maxOutputTokens)
      const added = on.system.replace(off.system.slice(0, off.system.indexOf(NOTES)), '').replace(NOTES, '')
      assert.ok(on.system.startsWith(off.system.slice(0, off.system.indexOf(NOTES)).trimEnd()), 'everything the section was told before is still there, in the same place')
      assert.match(added, /^Interactive figure\. The plan gives this section a figure for the student to work with their own hands/)
      assert.match(added, /A figure should explain a relationship or a step that the student needs to understand/)
      assert.match(added, /Place it right after the paragraph that sets up what it shows/)
      assert.match(added, /Invite a prediction or comparison when it helps/)
      assert.match(added, /Include controls only when changing a value clarifies the concept; a clear static comparison can also earn its place/)
      assert.match(added, /State a number about the figure .* only if it is exactly what the figure computes from the values it opens with/)
      assert.match(added, /The explanation must stand without the figure/)
      assert.match(added, /no figure is better than a decorative one\. Write no figure the plan doesn't give, and never more than 2 in a section/)
      assert.match(added, /Format: a line ":::figure", then one JSON object exactly as specified below, then a line ":::"\. Nothing else goes inside the block/)
      assert.ok(added.includes(figureDef(type)!.guide), 'the guide comes from the registry')
      for (const other of FIGURE_TYPES.filter((t) => t !== type)) assert.ok(!on.system.includes(`{"type":"${other}"`), `no specification of ${other}`)
      assert.match(added, /never write (those numbers|the path or the counts) into the specification/)
      assert.doesNotMatch(added, /javascript|function\s*\(|=>|eval|script/i, 'a figure is data: nothing asks for code')
      // The prompt differs in one place: the concept the figure is for says what the figure is for.
      const changed = on.prompt.split('\n').filter((line) => !off.prompt.split('\n').includes(line))
      assert.equal(changed.length, 1)
      assert.match(changed[0], new RegExp(`^- .* Its interactive figure \\(${type}\\): .+\\.$`))
      assert.ok(on.system.length - off.system.length < 4200, 'about a thousand tokens more, for this section alone')
    }
  })

  test('a section with two planned figures is told so once, with each kind’s specification once', () => {
    const lesson = keptLesson(NORMAL, true)
    const both = { ...lesson, outline: lesson.outline.map((s) => (s.id === 's2' ? { ...s, concepts: ['The normal distribution', 'The 68-95-99.7 rule'] } : s.id === 's3' ? { ...s, concepts: [] } : s)) }
    const req = request(NORMAL, both, 's2', { figures: true })
    assert.match(req.system, /Interactive figures\. The plan gives this section 2 figures .* with the concept each is for/)
    assert.equal(req.system.split(figureDef('normal_distribution')!.guide).length - 1, 1)
    assert.equal(req.prompt.split('Its interactive figure (normal_distribution)').length - 1, FIGURES_PER_SECTION)
  })
})

describe('the request for every other section', () => {
  test('before the first figure of a lesson, it is exactly the request made with figures off', () => {
    for (const m of TAUGHT) {
      const lesson = keptLesson(m, true)
      const first = lesson.outline.findIndex((s) => plannedFigures(lesson.outline, lesson.plan, s.id, true)!.length)
      assert.ok(first >= 1)
      for (const s of lesson.outline.slice(0, first)) assert.deepEqual(request(m, lesson, s.id, { figures: true }), request(m, lesson, s.id, { figures: false }), `${m.id} ${s.id}`)
    }
  })

  test('right after a section with a figure, it is told it has none; later ones only read of the figure in the digest', () => {
    const lesson = keptLesson(NORMAL, true)
    // s4 follows s3, which holds a figure.
    const after = request(NORMAL, lesson, 's4', { figures: true })
    assert.match(after.system, /The previous section holds an interactive figure \(its ":::figure" block\), which the plan gave it\. This section has none: don’t write a figure block\./)
    assert.doesNotMatch(after.system, /Interactive figure\. The plan gives/)
    assert.ok(!after.system.includes('{"type":"normal_distribution"'), 'no specification to copy from the instructions')
    assert.match(after.prompt, /- "The density and its two parameters": .*gave the student the interactive figure "How \$\\mu\$ and \$\\sigma\$ shape the normal curve"/)
    // s5 follows s4, which has none.
    const later = request(NORMAL, lesson, 's5', { figures: true })
    assert.doesNotMatch(later.system, /figure/i)
    assert.match(later.prompt, /gave the student the interactive figure "Exam scores within one, two and three standard deviations"/)
    assert.equal(later.system, request(NORMAL, lesson, 's5', { figures: false }).system)
  })

  test('the digest of a section without figures is what it always was', () => {
    for (const { section, text } of FIGURE_CASES) {
      const plain = withoutFigureBlocks(text)
      assert.doesNotMatch(digestOf(section.id, section.title, plain), /figure/)
      assert.equal(digestOf(section.id, section.title, text).replace(/; gave the student the interactive figure "[^"]*"/, ''), digestOf(section.id, section.title, plain))
    }
  })

  test('with the flag off, a lesson planned with figures is written like any other (the switch that turns them off)', () => {
    for (const { m, lesson, section } of FIGURE_CASES) {
      const old = keptLesson(m, false)
      const written = writtenUpTo(m, lesson, section.id, { figures: false })
      assert.deepEqual(request(m, lesson, section.id, { written }), request(m, old, section.id, { written }))
      assert.deepEqual(request(m, lesson, section.id, { figures: false, written }), request(m, old, section.id, { written }))
      assert.equal(plannedFigures(lesson.outline, lesson.plan, section.id, false), null)
    }
  })

  test('with the flag on, a lesson planned before figures is written exactly as before', () => {
    for (const m of TAUGHT) {
      const old = keptLesson(m, false)
      for (const s of old.outline) {
        const written = writtenUpTo(m, old, s.id, { figures: false })
        assert.deepEqual(request(m, old, s.id, { figures: true, written }), request(m, old, s.id, { written }), `${m.id} ${s.id}`)
        assert.equal(plannedFigures(old.outline, old.plan, s.id, true), null)
        assert.ok(!('figures' in expectFor(m, old, s.id, true)), 'and what it draws is compared with no plan')
      }
    }
  })
})

describe('the checks of a section with a figure', () => {
  test('the hand-written sections pass, draw the planned kind, and say nothing about their figures', () => {
    for (const { m, lesson, section, text } of FIGURE_CASES) {
      const kept = repairSection(text, section.title)
      assert.equal(kept, text.trim(), 'nothing to repair')
      const result = checkSection(kept, expectFor(m, lesson, section.id))
      assert.deepEqual(result.errors, [], `${m.id} ${section.id}`)
      assert.deepEqual(result.warnings.filter((w) => w.code.startsWith('figure-')), [])
      assert.deepEqual(figureSummary(kept), { blocks: 1, drawn: [expectFor(m, lesson, section.id).figures![0].type], invalid: 0 })
    }
  })

  test('a planned figure left out, one the plan didn’t give, and one too many are warnings, never errors', () => {
    const { m, lesson, section, text } = FIGURE_CASES[0]
    const expect = expectFor(m, lesson, section.id)
    const without = checkSection(withoutFigureBlocks(text), expect)
    assert.deepEqual(without.errors, [])
    assert.deepEqual(without.warnings.map((w) => w.code), ['figure-missing'])
    assert.match(without.warnings[0].message, /The plan gives this section a normal_distribution figure, and it has none that can be drawn\./)
    // The same section in a lesson whose plan gives it none.
    const unplanned = checkSection(text, { ...expect, figures: [] })
    assert.deepEqual(unplanned.errors, [])
    assert.deepEqual(unplanned.warnings.map((w) => w.code), ['figure-unplanned'])
    // The same block three times: the page draws two, and only one was planned.
    const { lines, from, to } = figureLines(text)
    const block = lines.slice(from, to + 1)
    const thrice = [...lines.slice(0, to + 1), '', ...block, '', ...block, ...lines.slice(to + 1)].join('\n')
    const many = checkSection(thrice, expect)
    assert.deepEqual(many.errors, [])
    assert.deepEqual(many.warnings.map((w) => w.code).sort(), ['figure-limit', 'figure-unplanned'])
    assert.equal(figureSummary(thrice).drawn.length, FIGURES_PER_SECTION)
    // Without a plan to compare with (any lesson planned before figures), only what can't be drawn is said.
    const noPlan = { ...expect }
    delete noPlan.figures
    assert.deepEqual(checkSection(withoutFigureBlocks(text), noPlan).warnings, [])
    assert.deepEqual(checkSection(thrice, noPlan).warnings.map((w) => w.code), ['figure-limit'])
  })
})

describe('an invalid specification never keeps the student from the explanation', () => {
  test('each way of getting a figure block wrong: the section is kept, the figure is not drawn, nothing of it is shown as text', () => {
    for (const { m, lesson, section, text } of FIGURE_CASES) {
      const expect = expectFor(m, lesson, section.id)
      const baseline = checkSection(repairSection(withoutFigureBlocks(text), section.title), expect)
      assert.deepEqual(baseline.errors, [])
      for (const [name, breakIt] of Object.entries(BROKEN_FIGURES)) {
        const label = `${m.id} ${section.id}: ${name}`
        const broken = breakIt(text)
        assert.notEqual(broken, text, label)
        const kept = repairSection(broken, section.title)
        const result = checkSection(kept, expect)
        assert.deepEqual(result.errors, [], label)
        assert.equal(result.words, baseline.words, `${label}: the explanation is counted whole, and nothing else is`)
        const blocks = parseSection(section.id, kept)
        assert.deepEqual(drawnFigures(blocks), [], `${label}: nothing is drawn`)
        assert.deepEqual(prose(blocks).filter((p) => SPILLED.test(p)), [], `${label}: no line of the specification is shown`)
        assert.ok(result.warnings.some((w) => w.code === 'figure-invalid' || w.code === 'figure-missing'), label)
        assert.ok(figuresOf(blocks).length <= 1, label)
        // Every block of the explanation is still there, in order.
        assert.deepEqual(prose(blocks), prose(parseSection(section.id, withoutFigureBlocks(text))), label)
      }
    }
  })

  test('a block written loosely is still the figure it was meant to be', () => {
    for (const { m, lesson, section, text } of FIGURE_CASES)
      for (const [name, loosen] of Object.entries(LOOSE_FIGURES)) {
        const label = `${m.id} ${section.id}: ${name}`
        const kept = repairSection(loosen(text), section.title)
        const result = checkSection(kept, expectFor(m, lesson, section.id))
        assert.deepEqual(result.errors, [], label)
        assert.deepEqual(result.warnings.filter((w) => w.code.startsWith('figure-')), [], label)
        assert.equal(drawnFigures(parseSection(section.id, kept)).length, 1, label)
        assert.deepEqual(prose(parseSection(section.id, kept)), prose(parseSection(section.id, withoutFigureBlocks(text))), label)
      }
  })

  test('prose a model put inside the block, after the object, stays prose, and the figure is drawn', () => {
    for (const { m, lesson, section, text } of FIGURE_CASES) {
      const kept = repairSection(withCaptionInside(text), section.title)
      const blocks = parseSection(section.id, kept)
      assert.equal(drawnFigures(blocks).length, 1)
      assert.deepEqual(checkSection(kept, expectFor(m, lesson, section.id)).errors, [])
      assert.ok(prose(blocks).includes('This figure shows the idea of the section.'))
      assert.deepEqual(prose(blocks).filter((p) => SPILLED.test(p)), [])
    }
  })

  test('what couldn’t be read is replaced by a block that says only that, and the checks say why', () => {
    const { m, lesson, section, text } = FIGURE_CASES[0]
    const kept = repairSection(BROKEN_FIGURES['a string broken over two lines'](text), section.title)
    assert.match(kept, new RegExp(`^:::figure\\n\\{"type":"${UNREADABLE_FIGURE_TYPE}"\\}\\n:::$`, 'm'))
    assert.doesNotMatch(kept, /"controls"/)
    const warning = checkSection(kept, expectFor(m, lesson, section.id)).warnings.find((w) => w.code === 'figure-invalid')!
    assert.match(warning.message, /its specification was not one JSON object .* so it was set aside/)
  })

  test('text without a broken figure is not touched at all', () => {
    for (const { text } of FIGURE_CASES) {
      assert.equal(containFigures(text), text)
      assert.equal(containFigures(withoutFigureBlocks(text)), withoutFigureBlocks(text))
    }
    // A box a lesson called "figure" before figures existed, and a fence shown inside a code block, are not figures.
    const legacy = ':::figure The bell curve\nA symmetric curve centred at the mean.\n:::\n\n```\n:::figure\n{"type": "x"\n```\n\nMore text.'
    assert.equal(containFigures(legacy), legacy)
    // A fence with nothing after it and prose below is a figure never written: the fence goes, the prose stays.
    assert.equal(containFigures('Before.\n\n:::figure\n\nAfter, which is prose.'), `Before.\n\n:::figure\n{"type":"${UNREADABLE_FIGURE_TYPE}"}\n:::\n\nAfter, which is prose.`)
    assert.equal(setAsideFigures('No figure here.'), 'No figure here.')
  })

  test('prose that follows a specification its writer abandoned stays in the lesson', () => {
    const { text, section } = FIGURE_CASES[0]
    const kept = repairSection(BROKEN_FIGURES['the object cut off and its fence forgotten'](text), section.title)
    assert.match(kept, /With \$\\mu = 0\$ and \$\\sigma = 1\$ the shaded area from \$-1\$ to \$1\$ is \$0\.6827\$/)
    assert.match(kept, /:::note The height of the curve is not a probability/)
  })

  test('damaged figure blocks preserve the explanation; numerical conflicts require correction', async () => {
    console.warn = () => {}
    let cases = 0
    let setAside = 0
    let spilled = 0
    for (const [index, { m, lesson, section, text }] of FIGURE_CASES.entries()) {
      const expect = expectFor(m, lesson, section.id)
      const explanation = prose(parseSection(section.id, withoutFigureBlocks(text)))
      const random = seeded(20261201 + index)
      const drafts = [...Object.values(BROKEN_FIGURES).map((f) => f(text)), ...Object.values(LOOSE_FIGURES).map((f) => f(text)), ...Array.from({ length: 150 }, () => damaged(text, random))]
      for (const draft of drafts) {
        const contradiction = checkSection(repairSection(draft, section.title), expect).errors.some((p) => p.code === 'figure-text-mismatch')
        const emitted: StreamEvent[] = []
        let saved: SectionOutcome | null = null
        const outcome = await writeCheckedSection({
          expect,
          first: { system: 's', prompt: 'p', maxOutputTokens: 8000 },
          rewrite: (_draft, problems) => {
            assert.ok(contradiction && problems.some((p) => p.code === 'figure-text-mismatch'), 'only a numerical conflict requires correction')
            return { system: 's', prompt: 'Correct the numerical conflict.', maxOutputTokens: 8000 }
          },
          call: async (_req, attempt, onText) => {
            const content = attempt === 1 ? draft : text
            onText(content)
            return { text: content, finishReason: 'stop' }
          },
          classify: () => 'provider',
          emit: (e) => emitted.push(e),
          save: async (o) => void (saved = o),
        })
        cases++
        assert.equal(outcome?.status, 'complete', `kept: ${draft.slice(draft.indexOf(':::figure'), draft.indexOf(':::figure') + 400)}`)
        assert.equal(outcome!.attempts, contradiction ? 2 : 1)
        assert.deepEqual(outcome!.problems, [])
        assert.equal(saved, outcome)
        assert.equal(emitted.at(-1)?.type, 'complete')
        // Every paragraph of the explanation is there, in order: nothing of it was taken for part of the figure.
        const kept = prose(parseSection(section.id, outcome!.content))
        let at = 0
        for (const paragraph of explanation) {
          at = kept.indexOf(paragraph, at) + 1
          assert.ok(at > 0, `lost: ${paragraph.slice(0, 80)}`)
        }
        if (kept.length > explanation.length) spilled++
        if (outcome!.content.includes(UNREADABLE_FIGURE_TYPE)) setAside++
      }
    }
    assert.equal(spilled, 0, `${spilled} of ${cases} drafts left something of a specification in the text`)
    assert.equal(cases, FIGURE_CASES.length * (Object.keys(BROKEN_FIGURES).length + Object.keys(LOOSE_FIGURES).length + 150))
    assert.ok(setAside > 50, 'many of them had to be set aside')
  })

  test('a draft that fails only because of its figure is kept with the figure set aside, not rewritten', async () => {
    const warned: string[] = []
    console.warn = (line: unknown) => void warned.push(String(line))
    const { m, lesson, section, text } = FIGURE_CASES[2]
    // The object is abandoned after two lines for prose written inside the block, one line of it with a dollar sign
    // left open. Careful repair keeps prose, so those lines stay in the lesson, and the open dollar fails the checks.
    const { lines, from, to } = figureLines(text)
    const draft = [
      ...lines.slice(0, from + 3),
      'The tree is drawn here, and a search in it costs at most $3 comparisons.',
      'It holds seven keys.',
      'Every key appears once.',
      'Its root is the first key inserted.',
      ...lines.slice(to),
    ].join('\n')
    const expect = expectFor(m, lesson, section.id)
    assert.equal(checkSection(repairSection(draft, section.title), expect).ok, false, 'as written, it fails its checks')
    const outcome = await writeCheckedSection({
      expect,
      first: { system: 's', prompt: 'p', maxOutputTokens: 8000 },
      rewrite: () => assert.fail('no rewrite'),
      call: async () => ({ text: draft, finishReason: 'stop' }),
      classify: () => 'provider',
      emit: () => {},
      save: async () => {},
    })
    assert.equal(outcome?.status, 'complete')
    assert.equal(outcome!.attempts, 1)
    assert.match(outcome!.content, new RegExp(`"type":"${UNREADABLE_FIGURE_TYPE}"`))
    assert.deepEqual(outcome!.warnings.map((w) => w.code).sort(), ['figure-invalid', 'figure-missing'])
    assert.equal(warned.filter((l) => l.includes('"section_figure_set_aside"')).length, 1)
    assert.doesNotMatch(outcome!.content, /The tree is drawn here/, 'what was inside the block went with it')
    assert.match(outcome!.content, /The search for \$60\$ compared it with \$50\$ and went right/, 'the explanation after it is whole')
    assert.doesNotMatch(warned.join('\n'), /tree is drawn|seven keys/, 'the log names the checks that failed, never what the section says')
  })

  test('a draft that fails for another reason is rewritten as always, and the rewrite is told what is wrong with the figure', async () => {
    console.warn = () => {}
    const { m, lesson, section, text } = FIGURE_CASES[0]
    const expect = expectFor(m, lesson, section.id)
    // The concept's name never appears, and the figure's standard deviation is off its steps.
    const bad = text.replaceAll('normal', 'bell-shaped').replace('"sd": { "value": 1,', '"sd": { "value": 1.1,')
    const told: string[][] = []
    const outcome = await writeCheckedSection({
      expect,
      first: { system: 's', prompt: 'p', maxOutputTokens: 8000 },
      rewrite: (_draft, problems) => (told.push(problems.map((p) => p.code)), { system: 's', prompt: 'again', maxOutputTokens: 8000 }),
      call: async (_req, attempt) => ({ text: attempt === 1 ? bad : text, finishReason: 'stop' }),
      classify: () => 'provider',
      emit: () => {},
      save: async () => {},
    })
    assert.equal(outcome?.status, 'complete')
    assert.equal(outcome!.attempts, 2)
    assert.deepEqual(told, [['concept-missing', 'figure-invalid']])
    assert.deepEqual(outcome!.warnings.filter((w) => w.code.startsWith('figure-')), [])
  })
})

describe('writing a section with a figure, end to end', () => {
  const lessonRows = (m: FigureMaterial, lesson: Lesson, upTo: string) => {
    const written = writtenUpTo(m, lesson, upTo)
    return seedFor(m, { lesson, sections: Object.entries(written).map(([id, content]) => done(id, content)) })
  }

  test('each subject: one call, the figure streamed with the text, kept and logged in kinds and counts', async () => {
    process.env.LYCEO_FIGURES = 'on'
    const logged: string[] = []
    console.log = (line: unknown) => void logged.push(String(line))
    const { writeSection, lectureView } = await import('../app/lib/server/lessons')
    for (const { m, lesson, section, text } of FIGURE_CASES) {
      const { db, tables } = memoryDb(lessonRows(m, lesson, section.id))
      const seen = fakeModels({ openai: [{ text }] })
      const out = await events(await writeSection(db, USER, MATERIAL_ID, section.id, CLOCK))
      assert.equal(seen.length, 1, 'a figure costs no call of its own')
      assert.equal(seen[0].body.model, 'gpt-6.2-sol')
      assert.match(seen[0].text, /Interactive figure\. The plan gives this section a figure/)
      // The stream is the one every section has: writing, then checking, then the kept text.
      assert.deepEqual(
        out.filter((e) => e.type === 'state').map((e) => (e as { state: string }).state),
        ['generating', 'validating'],
      )
      assert.equal(out.filter((e) => e.type === 'delta').map((e) => (e as { text: string }).text).join(''), text, 'the figure block arrives in the stream, in its place in the text')
      assert.ok(out.filter((e) => e.type === 'delta').length > 20, 'in many pieces, like the rest')
      assert.deepEqual(out.at(-1), { type: 'complete', content: text.trim() })
      const row = tables.lesson_sections.find((r) => r.section_id === section.id)!
      assert.equal(row.status, 'complete')
      assert.equal(row.attempts, 1)
      assert.deepEqual(row.problems, [])
      assert.equal(figureSummary(String(row.content)).drawn.length, 1)
      // The page reads it back with the sections before it untouched.
      const view = await lectureView(db, USER, MATERIAL_ID, CLOCK)
      assert.equal(view.lesson!.sections[section.id], text.trim())
      for (const [id, content] of Object.entries(writtenUpTo(m, lesson, section.id))) assert.equal(view.lesson!.sections[id], content)
    }
    const logs = logged.filter((l) => l.includes('"lesson_section_figures"')).map((l) => JSON.parse(l))
    assert.deepEqual(logs.map((l) => [l.section, l.status, l.attempts, l.planned, l.drawn, l.invalid, l.warnings]), [
      ['s2', 'complete', 1, ['normal_distribution'], ['normal_distribution'], 0, []],
      ['s3', 'complete', 1, ['normal_distribution'], ['normal_distribution'], 0, []],
      ['s3', 'complete', 1, ['bst_search'], ['bst_search'], 0, []],
      ['s3', 'complete', 1, ['gradient_field'], ['gradient_field'], 0, []],
    ])
    assert.ok(logs.every((l) => Object.keys(l).length === 9))
  })

  test('a specification that can’t be drawn: still one call, the section complete, the problem kept as a warning', async () => {
    process.env.LYCEO_FIGURES = 'on'
    const logged: string[] = []
    console.log = (line: unknown) => void logged.push(String(line))
    const { writeSection } = await import('../app/lib/server/lessons')
    const { m, lesson, section, text } = FIGURE_CASES[3]
    for (const name of ['a kind nobody knows', 'a string broken over two lines', 'the object cut off and its fence forgotten']) {
      const { db, tables } = memoryDb(lessonRows(m, lesson, section.id))
      const seen = fakeModels({ openai: [{ text: BROKEN_FIGURES[name](text) }] })
      const out = await events(await writeSection(db, USER, MATERIAL_ID, section.id, CLOCK))
      assert.equal(seen.length, 1, `${name}: no rewrite`)
      assert.equal(out.at(-1)?.type, 'complete', name)
      const row = tables.lesson_sections.find((r) => r.section_id === section.id)!
      assert.equal(row.status, 'complete')
      const problems = row.problems as { code: string; level: string }[]
      assert.deepEqual([...new Set(problems.map((p) => p.level))], ['warning'], name)
      assert.ok(problems.some((p) => p.code === 'figure-invalid'), name)
      assert.match(String(row.content), /The arrow grows as the point leaves the origin/, `${name}: the explanation after the figure is there`)
    }
    const logs = logged.filter((l) => l.includes('"lesson_section_figures"')).map((l) => JSON.parse(l))
    assert.deepEqual(logs.map((l) => [l.status, l.drawn, l.invalid]), [
      ['complete', [], 1],
      ['complete', [], 1],
      ['complete', [], 1],
    ])
  })

  test('flag off: the same lesson’s section is asked for without a word about figures, and nothing is logged', async () => {
    const logged: string[] = []
    console.log = (line: unknown) => void logged.push(String(line))
    const { writeSection } = await import('../app/lib/server/lessons')
    const { m, lesson, section, text } = FIGURE_CASES[2]
    const written = writtenUpTo(m, lesson, section.id)
    const { db, tables } = memoryDb(seedFor(m, { lesson, sections: Object.entries(written).map(([id, content]) => done(id, content)) }))
    const seen = fakeModels({ openai: [{ text: withoutFigureBlocks(text) }] })
    const out = await events(await writeSection(db, USER, MATERIAL_ID, section.id, CLOCK))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.doesNotMatch(seen[0].text, /figure/i)
    assert.deepEqual(tables.lesson_sections.find((r) => r.section_id === section.id)!.problems, [], 'no figure was planned as far as this request knows')
    assert.equal(logged.filter((l) => l.includes('lesson_section_figures')).length, 0)
  })

  test('a section already kept is returned as it is, flag on or off: nothing is written again', async () => {
    process.env.LYCEO_FIGURES = 'on'
    const { writeSection } = await import('../app/lib/server/lessons')
    const { m, section } = FIGURE_CASES[0]
    const old = keptLesson(m, false)
    const before = writtenUpTo(m, old, 's4', { figures: false })
    const { db, tables } = memoryDb(seedFor(m, { lesson: old, sections: Object.entries(before).map(([id, content]) => done(id, content)) }))
    const snapshot = structuredClone(tables.lesson_sections)
    const seen = fakeModels({ openai: [{ text: 'never used' }] })
    const res = await writeSection(db, USER, MATERIAL_ID, section.id, CLOCK)
    assert.deepEqual(await res.json(), { content: before[section.id] })
    assert.equal(seen.length, 0)
    assert.deepEqual(tables.lesson_sections, snapshot)
  })
})

describe('the kinds a section can be told about', () => {
  test('every kind in the registry has a guide that shows its JSON and forbids writing computed numbers into it', () => {
    for (const type of FIGURE_TYPES as FigureType[]) {
      const guide = figureDef(type)!.guide
      assert.ok(guide.startsWith(`${type}: `))
      assert.match(guide, new RegExp(`\\{"type":"${type}","v":1,"title":"\\.\\.\\.","goal":"\\.\\.\\.","look":"\\.\\.\\."`))
      assert.match(guide, /never write .* into the specification/)
    }
  })
})
