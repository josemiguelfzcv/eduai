import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { z } from 'zod'
import { DEPTHS, type TechnicalDepth } from '../app/lib/depth'
import { checkSection, citedPages, repairSection, type SectionExpectation } from '../app/lib/lesson-checks'
import { joinPages, splitPages } from '../app/lib/skill-map'
import { aroundQuote } from '../app/lib/server/ask-context'
import {
  ASK_DEPTH,
  askRequestV2,
  CURRICULUM_AND_TEACHING,
  DEPTH_RULES,
  digestOf,
  explanationRequestV2,
  intuitiveQuestion,
  planRequest,
  planSchema,
  readPlan,
  sectionRequestV2,
  TEACHER_V2,
  withIntroduction,
  type LessonPlan,
} from '../app/lib/server/prompts-v2'
import { blockText, cleanOutline, parseSection, type Block, type OutlineSection } from '../app/lib/written-lesson'
import { events, fakeModels, memoryDb } from './helpers/fakes'

// Pedagogical autonomy with source grounding. The lecture decides what is taught: its concepts, results, formulas,
// notation and objectives, held to by the plan and the checks as before. Lyceo decides how: its own examples, simpler
// numbers, analogies, background and order of what builds on what, at every depth and in Ask Lyceo. What Lyceo makes
// up is never cited to a page or credited to the professor, and none of it costs another model call or a rewrite.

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
const NOW = '2026-11-20T10:00:00Z'
const clock = { tz: 'America/New_York', today: '2026-11-30' }
const filler = (n: number) =>
  Array.from({ length: n }, (_, i) => `Step ${i + 1} of the reasoning adds one more plain idea for the student to hold.`).join(' ')

// The lecture from the brief: feature attribution, taught there with a network that predicts who watches sports.
const LECTURE = joinPages([
  'Responsible AI, lecture 6: explaining predictions. Why a model decided matters for trust and for fixing it.',
  'Feature attribution gives each input feature a share of one prediction: phi_i = f(x) - f(x without i).',
  'Attributions are relative to a baseline: the prediction with no features at all.',
  'Additivity: the shares of all features add up to f(x) minus the baseline prediction.',
  'Example: a neural network predicts whether someone watches sports from age, hours online and favourite team. Removing favourite team drops the prediction from 0.81 to 0.35.',
  'Limitations: correlated features share credit in ways that can mislead.',
])
const PAGES = splitPages(LECTURE.text, LECTURE.pages)
const KEY = '$\\phi_i = f(x) - f(x_{\\setminus i})$'
const SPORTS = 'A neural network predicting whether someone watches sports from age, hours online and favourite team.'

const PLAN: LessonPlan = {
  version: 'lesson-v2.2',
  orientation: {
    problem: 'Why did the model make this one prediction, and how much did each input matter?',
    whyItMatters: 'Explanations let people trust a model, contest a decision and find its mistakes.',
    prerequisites: ['What a model prediction is'],
    roadmap: 'Feature attribution gives each feature a share of one prediction, measured against a baseline.',
    outcomes: ['Explain what a feature attribution measures', 'Compute attributions for a small model'],
    hook: 'Splitting a restaurant bill fairly among friends who ordered different dishes.',
    hookIsOwn: true,
    pages: [1, 2],
  },
  concepts: [
    {
      name: 'Feature attribution',
      dependsOn: ['What a model prediction is'],
      keyResult: KEY,
      mistakes: ['Reading an attribution as a causal effect in the world.'],
      approach: 'A two-feature house price model where removing each feature changes the price by a round amount.',
      lectureExample: { example: SPORTS, pages: [5], courseReliesOnIt: true },
    },
  ],
  notation: [{ symbol: '$\\phi_i$', meaning: 'the attribution of feature i' }],
}
const OUTLINE: OutlineSection[] = [
  { id: 's1', title: 'What this lecture is about', goal: 'See the problem.', kind: 'introduction', skillIds: [], pages: [1, 2], minutes: 4, concepts: [], workedExample: false },
  { id: 's2', title: 'Feature attribution', goal: 'Define and compute attributions.', kind: 'concept', skillIds: [], pages: [2], minutes: 8, concepts: ['Feature attribution'], workedExample: true },
  { id: 's3', title: 'Putting it together', goal: 'Tie the ideas together.', kind: 'summary', skillIds: [], pages: [4], minutes: 3, concepts: [] },
]
const EXPECT: SectionExpectation = {
  id: 's2',
  title: 'Feature attribution',
  kind: 'concept',
  minutes: 8,
  concepts: [{ name: 'Feature attribution', keyResult: KEY, lectureExamplePages: [5] }],
  workedExample: true,
  validPages: [1, 2, 3, 4, 5, 6],
}

// Lyceo's own example, written as a model writes it: cited, wrongly, to the lecture's pages.
const OWN = `:::example Lyceo example: A price with two features
A model prices a flat at $f(x) = 300$ thousand USD from its size and its floor (p. 2). Without the size it predicts $200$, so
$$\\phi_{\\text{size}} = 300 - 200 = 100$$
and without the floor it predicts $280$, so $\\phi_{\\text{floor}} = 20$ (pp. 2-3).
:::takeaways
- A feature's share is how much the prediction falls when it is removed (p. 2).
- Shares are in the units of the prediction.
:::
:::`
const THEIRS = `The lecture works the same idea on a harder case, where the prediction is a probability (p. 5).

:::example Watching sports
The network predicts that someone watches sports with probability $0.81$; without their favourite team it predicts $0.35$, so the team's attribution is $0.81 - 0.35 = 0.46$ (p. 5).
:::`
const sectionText = (o: { own?: string; lecture?: boolean; core?: boolean } = {}) =>
  [
    "What did each input contribute to one prediction? **Feature attribution** answers that by giving every feature a share of the model's output (p. 2).",
    o.core === false ? '' : `$$${KEY.slice(1, -1)}$$`,
    filler(14),
    o.own ?? OWN,
    o.lecture === false ? '' : THEIRS,
    filler(4),
  ]
    .filter(Boolean)
    .join('\n\n')
const SECTION = sectionText()
const ownBox = (text: string) =>
  parseSection('s2', text).find((b): b is Extract<Block, { type: 'box' }> => b.type === 'box' && !!b.own)

const request = (sectionId: string, depth: TechnicalDepth, plan: LessonPlan = PLAN) =>
  sectionRequestV2({ lectureTitle: 'Explaining predictions', outline: OUTLINE, plan, sectionId, skillNames: [], written: {}, pages: PAGES, notes: '', graded: false, depth })

describe('the lecture decides what is taught; Lyceo decides how', () => {
  test('the plan holds every idea of the lecture, and plans how to teach each one rather than copying the lecture', () => {
    const { system } = planRequest({ courseName: 'Responsible AI', lectureTitle: 'Explaining predictions', skills: [], pages: PAGES, graded: false })
    assert.ok(system.startsWith(TEACHER_V2))
    assert.match(system, /plan every idea it teaches, so nothing examinable is left out/)
    assert.match(system, /in teaching order: what builds on what, which need not be the lecture's order/)
    assert.match(system, /how you will make it click \(the simplest example, analogy or route in; your own when it beats the lecture's\)/)
    assert.match(system, /the example the lecture itself uses for it, if any, with whether the course relies on that example/)
    assert.match(system, /the lecture's own if it is clear, or a simpler one of yours: say which/)
    assert.match(system, /background the lecture assumes but a student may lack, taught from standard knowledge of the field/)
    assert.match(system, /What you say about the lecture must be in it\./, 'what the plan claims about the lecture is still held to it')
    assert.match(system, /Every concept is taught by exactly one section, and every skill below by at least one\./)
    assert.doesNotMatch(system, /Only (?:plan )?what the (?:material|lecture) supports/)
    assert.doesNotMatch(system, /teaches from the student's own lecture material/)

    // The planner must answer both for every concept: structured outputs require every field.
    const schema = z.toJSONSchema(planSchema) as {
      properties: Record<string, { required: string[]; items: { required: string[]; properties: Record<string, { required: string[] }> } }>
    }
    const concept = schema.properties.concepts.items
    assert.ok(concept.required.includes('approach') && concept.required.includes('lectureExample'))
    assert.deepEqual([...concept.properties.lectureExample.required].sort(), ['courseReliesOnIt', 'example', 'pages'])
    assert.ok(schema.properties.orientation.required.includes('hookIsOwn'))
  })

  test("the plan keeps each concept's route in and the lecture's own example, and reads plans made before them", () => {
    const sections = [
      { title: 'Feature attribution', goal: 'Define it.', kind: 'concept' as const, skillIds: [], pages: [2], minutes: 8, concepts: ['Feature attribution'], workedExample: true },
    ]
    const raw = {
      orientation: { ...PLAN.orientation!, pages: [1] },
      concepts: [
        { name: 'Feature attribution', dependsOn: [], keyResult: KEY, mistakes: [], approach: '  A house price model.  ', lectureExample: { example: SPORTS, pages: [5, 5, 0, 2.5, 9], courseReliesOnIt: true } },
        { name: 'Baselines', dependsOn: [], keyResult: '', mistakes: [], approach: '', lectureExample: { example: ' ', pages: [3], courseReliesOnIt: true } },
      ],
      notation: [],
      sections,
    }
    const read = readPlan(raw, cleanOutline(sections, { skillIds: new Set<number>(), pages: new Set([1, 2, 3, 4, 5, 6]) }))
    const { plan } = withIntroduction(read.outline, read.plan, [1, 2, 3, 4, 5, 6])
    assert.equal(plan.version, 'lesson-v2.2')
    assert.equal(plan.concepts[0].approach, 'A house price model.')
    assert.deepEqual(plan.concepts[0].lectureExample, { example: SPORTS, pages: [5], courseReliesOnIt: true }, 'only pages the lecture has, once each')
    assert.equal(plan.concepts[1].lectureExample, null, 'no example named, none kept')
    assert.equal(plan.orientation?.hookIsOwn, true)

    const before = { ...PLAN.orientation! }
    delete before.hookIsOwn
    const old = readPlan({ orientation: before, concepts: [{ name: 'Baselines', dependsOn: [], keyResult: '', mistakes: [] }], notation: [], sections: [] }, [])
    assert.equal(old.plan.concepts[0].approach, '')
    assert.equal(old.plan.concepts[0].lectureExample, null)
    assert.equal(old.plan.orientation?.hookIsOwn, false)
  })

  test('a section is taught Lyceo’s way at every depth, and held to the same concepts, notation and pages at every depth', () => {
    for (const depth of DEPTHS) {
      const { system, prompt } = request('s2', depth)
      assert.ok(system.startsWith(TEACHER_V2))
      assert.ok(system.includes(CURRICULUM_AND_TEACHING))
      assert.ok(system.includes(DEPTH_RULES[depth]))
      assert.match(system, /Use your own examples \(simpler numbers, familiar settings\), analogies, an alternative approach, first principles/)
      assert.match(system, /mathematically consistent: every number must work out/)
      assert.match(system, /Nothing examinable is dropped or quietly changed/)
      assert.match(system, /Where the field's usual convention differs from the course's, keep the course's and point out the difference once\./)
      assert.match(system, /Don't force an analogy or example/)
      assert.match(system, /Make it your own, as simple as the idea allows, unless the lecture's example is already the clearest/)
      assert.match(system, /never what is examinable/)
      assert.doesNotMatch(system, /Stay faithful to the lecture|Beyond the slides|teaches from the student's own lecture material/)
      assert.match(prompt, /Concepts it is responsible for:\n- Feature attribution\. Builds on: What a model prediction is\. Core: \$\\phi_i/)
      assert.match(prompt, /They set what to teach, its terms and its notation; their explanations and examples are one way to teach it, not the only one:/)
    }
    assert.match(DEPTH_RULES.low, /a simple, familiar example of your own or an everyday analogy, before any definition/)
    assert.match(DEPTH_RULES.low, /teach the background a step needs/)
    assert.match(DEPTH_RULES.medium, /Use an example of your own whenever it makes the idea clearer than the lecture's/)
    assert.match(DEPTH_RULES.high, /make it a rigorous one of your own/)
    // Apart from the depth's own rules, the request is the same: what is taught, the lecture's example and its pages.
    const apart = (d: TechnicalDepth) => {
      const r = request('s2', d)
      return { system: r.system.replace(DEPTH_RULES[d], ''), prompt: r.prompt }
    }
    assert.deepEqual(apart('low'), apart('medium'))
    assert.deepEqual(apart('high'), apart('medium'))
  })

  test("where the course relies on the lecture's example, the section teaches a simpler one first, then comes back to it, with its page in hand", () => {
    const { prompt } = request('s2', 'medium')
    assert.match(prompt, /A way to make it click: A two-feature house price model/)
    assert.match(
      prompt,
      /The lecture's own example, which the course relies on: A neural network predicting whether someone watches sports from age, hours online and favourite team \(p\. 5\)\. Teach with a simpler example of yours first, then walk through the lecture's and cite its page\./,
    )
    assert.match(prompt, /--- Page 5 ---\nExample: a neural network predicts whether someone watches sports/, 'its page is given even though the section draws on p. 2')

    // An example the course doesn't rely on is offered, not imposed, and brings no pages of its own.
    const optional: LessonPlan = { ...PLAN, concepts: [{ ...PLAN.concepts[0], lectureExample: { example: SPORTS, pages: [5], courseReliesOnIt: false } }] }
    const other = request('s2', 'medium', optional)
    assert.match(other.prompt, /The lecture's own example: A neural network .* \(p\. 5\)\. Use it only if it is the clearest way in\./)
    assert.doesNotMatch(other.prompt, /--- Page 5 ---/)

    // A plan made before lesson v2.2 is written from as before.
    const before: LessonPlan = { ...PLAN, version: 'lesson-v2.1', concepts: [{ name: 'Feature attribution', dependsOn: [], keyResult: KEY, mistakes: [] }] }
    const old = request('s2', 'medium', before)
    assert.match(old.prompt, /- Feature attribution\. Builds on: nothing earlier\. Core: .*Common mistakes: none listed\n/)
    assert.doesNotMatch(old.prompt, /make it click|lecture's own example/)
  })

  test('the introduction may open with Lyceo’s own example, cited to no page, and says only what is true of the lecture', () => {
    for (const depth of DEPTHS) {
      const { system } = request('s1', depth)
      assert.ok(system.includes(CURRICULUM_AND_TEACHING))
      assert.match(system, /Open with something concrete: the opening example below, or a simpler, more familiar one of your own\./)
      assert.match(system, /An opening example or application: Splitting a restaurant bill fairly .* \(yours, not the lecture's: cite no page for it\)/)
      assert.match(system, /cite its pages, like \(p\. 3\), only for what is on them: never credit the lecture with what it doesn't say/)
      assert.doesNotMatch(system, /Don't invent claims, numbers or sources/)
    }
  })

  test('feedback after a wrong answer uses an example of its own, and keeps its citation to the lecture exact', () => {
    const { system } = explanationRequestV2({
      skill: { id: 1, name: 'Feature attribution', objective: null, excerpts: [{ materialId: 7, page: 2, text: 'Feature attribution gives each input feature a share.', quote: null }] },
      question: { prompt: 'What does phi_i measure?' },
      answer: 'The weight of feature i.',
      verdict: 'incorrect',
      mistake: null,
      solution: 'The change in the prediction when feature i is removed.',
      correctAnswer: 'The change in the prediction when feature i is removed.',
      round: 2,
      firstExplanation: 'An attribution is a share of the prediction.',
      graded: false,
    })
    assert.match(system, /work a small example of your own when it clarifies the repair \(never present it as the lecture's\)/)
    assert.match(system, /if the mistake shows a missing prerequisite, teach that first/)
    assert.match(system, /Cite the page you draw on and copy a short quote from it exactly/)
    assert.match(system, /Preserve correct reasoning/)
    assert.match(system, /For an arithmetic slip, correct that step/)
    assert.match(system, /without assuming a misconception the answer does not demonstrate/)
  })

  test('asking for help without giving an answer does not invent a diagnosis', () => {
    const input = {
      skill: { id: 1, name: 'Conditional probability', objective: 'Condition on an event', excerpts: [] },
      question: { prompt: 'Compute P(A given B).' }, answer: '', verdict: 'incorrect' as const, mistake: null,
      solution: 'Restrict the denominator to B.', correctAnswer: '0.5', round: 1 as const,
      firstExplanation: null, graded: false,
    }
    const { system } = explanationRequestV2(input)
    assert.match(system, /there is no reasoning to diagnose/)
    assert.match(system, /without inventing a misconception/)
    const partial = explanationRequestV2({ ...input, answer: 'P(A and B)', verdict: 'partial' })
    assert.match(partial.system, /say what was right in a few words/)
    assert.doesNotMatch(partial.system, /there is no reasoning to diagnose/)
  })
})

describe('checks: Lyceo’s own examples pass, and the lecture is held to as before', () => {
  test('a section that teaches with its own example passes as it is: no rewrite, nothing to report', () => {
    const result = checkSection(repairSection(SECTION, 'Feature attribution'), EXPECT)
    assert.deepEqual(result.errors, [])
    assert.deepEqual(result.warnings, [])
    // Lyceo's own example is a worked example in its own right: the lecture's isn't needed for the check.
    const ownOnly = { ...EXPECT, concepts: [{ name: 'Feature attribution', keyResult: KEY }] }
    assert.deepEqual(checkSection(repairSection(sectionText({ lecture: false }), 'Feature attribution'), ownOnly).errors, [])
  })

  test('the lecture’s concepts, core results, worked example and real pages are still required', () => {
    const codes = (text: string, expect: SectionExpectation = EXPECT) => checkSection(repairSection(text, expect.title), expect).errors.map((e) => e.code)
    assert.deepEqual(codes(sectionText({ core: false })), ['concept-core-missing'], 'its own example doesn’t stand in for the lecture’s formula')
    assert.deepEqual(codes(SECTION, { ...EXPECT, concepts: [...EXPECT.concepts, { name: 'Baseline prediction' }] }), ['concept-missing'])
    assert.deepEqual(codes(`${SECTION}\n\nThe lecture returns to this on its last slide (p. 9).`), ['citation'])
    const unworked = sectionText({ own: 'Each feature gets its share, and the shares are compared.', lecture: false })
    assert.deepEqual(codes(unworked, { ...EXPECT, concepts: [{ name: 'Feature attribution', keyResult: KEY }] }), ['example-missing'])
  })

  test('Lyceo’s own example is never cited to the lecture: its citations are taken out, and the lecture’s are kept', () => {
    const out = repairSection(SECTION, 'Feature attribution')
    const own = ownBox(out)
    assert.ok(own)
    assert.equal(own.title, 'A price with two features')
    assert.deepEqual(citedPages(blockText(own)), [], 'not in its text, nor in its takeaways')
    assert.match(out, /from its size and its floor\. Without the size/)
    assert.match(out, /\$\\phi_\{\\text\{floor\}\} = 20\$\./)
    assert.match(out, /a share of the model's output \(p\. 2\)\./, 'the lecture’s definition keeps its page')
    assert.match(out, /\$0\.81 - 0\.35 = 0\.46\$ \(p\. 5\)\./, 'the lecture’s own example keeps its page')
    assert.equal(repairSection(out, 'Feature attribution'), out, 'repairing twice changes nothing')
  })

  test('a page named in a sentence of Lyceo’s own example is reported, never a reason to rewrite', () => {
    const named = SECTION.replace('Without the size', 'As on p. 4, without the size')
    const result = checkSection(repairSection(named, 'Feature attribution'), EXPECT)
    assert.ok(result.ok)
    assert.deepEqual(result.warnings.map((w) => w.code), ['own-example-cited'])
  })

  test('a lecture example the course relies on, never come back to, is noted, not rewritten', () => {
    const result = checkSection(repairSection(sectionText({ lecture: false }), 'Feature attribution'), EXPECT)
    assert.ok(result.ok)
    assert.deepEqual(result.warnings.map((w) => w.code), ['lecture-example-skipped'])
    assert.match(result.warnings[0].message, /"Feature attribution" \(p\. 5\)/)
  })
})

describe('telling Lyceo’s examples from the lecture’s', () => {
  test('an example titled "Lyceo example" is read as Lyceo’s own, and its label kept apart from its title', () => {
    const read = (fence: string) => {
      const box = parseSection('s', `${fence}\nSome text.\n:::`)[0]
      assert.equal(box.type, 'box')
      return box.type === 'box' ? [box.kind, box.title, !!box.own] : null
    }
    assert.deepEqual(read(':::example Lyceo example: Two scores'), ['example', 'Two scores', true])
    assert.deepEqual(read(':::example Lyceo’s example — Two scores'), ['example', 'Two scores', true])
    assert.deepEqual(read(':::example lyceo example'), ['example', null, true])
    assert.deepEqual(read(':::example Two scores'), ['example', 'Two scores', false])
    assert.deepEqual(read(':::example Lyceo examples of failure'), ['example', 'Lyceo examples of failure', false])
    assert.deepEqual(read(':::note Lyceo example: a warning'), ['note', 'Lyceo example: a warning', false], 'only examples')
  })

  test('later sections and Ask Lyceo are told which examples are Lyceo’s own', () => {
    assert.match(digestOf('s2', 'Feature attribution', SECTION), /worked A price with two features \(Lyceo's own example\); Watching sports/)
    const around = aroundQuote('s2', SECTION, 'Without the size it predicts')
    assert.match(around ?? '', /\[example \(Lyceo's own, not the lecture's\): A price with two features\]/)
  })
})

describe('Ask Lyceo explains another way', () => {
  test('its rules ask for a new way in, never the passage reworded, and keep to the course and its pages', () => {
    for (const depth of DEPTHS) {
      const { system, messages } = askRequestV2({ background: 'Background.', history: [], question: 'Why a baseline?', notes: '', depth })
      assert.ok(system.startsWith(TEACHER_V2))
      assert.ok(system.includes(ASK_DEPTH[depth]))
      assert.match(system, /don't just reword it: the lesson's explanation is already in front of them/)
      assert.match(
        system,
        /an example of your own \(simpler numbers, a familiar setting\), the idea from first principles, the background a step relies on that they may be missing, the same argument in smaller steps, or a link to something they already know/,
      )
      assert.match(system, /take a different way in from the list above, not the same explanation reworded/)
      assert.match(system, /keep to their definitions, results and notation, and where the field's usual convention differs, say how/)
      assert.match(system, /Cite a page only for what is on it, like \(p\. 4\); your own examples and analogies are never cited or credited to the lecture/)
      assert.match(system, /Your lecture doesn't cover this, but \.\.\./)
      assert.doesNotMatch(system, /Stay with the lecture and the lesson/)
      assert.doesNotMatch(JSON.stringify(messages), /I will answer from this lecture and lesson/)
    }
    assert.match(ASK_DEPTH.low, /a simple example of your own or an everyday analogy/)
    assert.match(ASK_DEPTH.high, /use a rigorous example where one helps/)
  })

  test('“Explain more intuitively” asks for a simpler example than the lesson’s, and the background it needs first', () => {
    const q = intuitiveQuestion('Attributions are relative to a baseline.')
    assert.match(q, /more intuitively than the lesson does, not by rewording it/)
    assert.match(q, /a simpler example of your own \(easy numbers or a familiar situation\) or an everyday analogy, not the example the lesson already uses/)
    assert.match(q, /if it relies on an idea I may be missing, explain that first/)
    assert.match(q, /Keep it accurate, and keep everything the passage says\./)
  })
})

// ---------- end to end, with fakes for the database and the providers ----------

const INTRO = `Think of splitting a restaurant bill among friends who ordered different dishes: who owes what? ${filler(8)}`

function seed(o: { messages?: Record<string, unknown>[] } = {}) {
  return {
    materials: [
      {
        id: 7,
        user_id: USER,
        title: 'Explaining predictions',
        kind: 'pdf',
        academy_course_id: 3,
        status: 'mapped',
        policy: 'study',
        failure: null,
        role: 'lecture',
        sequence: 6,
        lecture_date: null,
        created_at: NOW,
        pages: LECTURE.pages,
        text: LECTURE.text,
      },
    ],
    academy_courses: [{ id: 3, name: 'Responsible AI', user_id: USER }],
    material_lessons: [
      { id: 5, material_id: 7, outline: OUTLINE, current_section: null, completed_sections: [], position: null, opened_at: NOW, plan: PLAN, depth: 'medium' },
    ],
    lesson_sections: [{ lesson_id: 5, section_id: 's1', content: INTRO, status: 'complete', attempts: 1, problems: [], depth: 'medium' }],
    lesson_messages: o.messages ?? [],
    users: [{ id: USER, career: 'Computer Science', learning_style: null, technical_depth: null }],
  }
}

describe('end to end: no extra model calls', () => {
  test('a section that teaches with its own example is written in one call, kept with its own example uncited', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const { db, tables } = memoryDb(seed())
    const seen = fakeModels({ openai: [{ text: SECTION }] })
    const out = await events(await writeSection(db, USER, 7, 's2', clock))
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen.length, 1, 'no rewrite, and no other call for examples or checking')
    assert.equal(seen[0].body.model, 'gpt-6.2-sol')
    assert.match(seen[0].text, /The lecture decides what is taught; you decide how to teach it\./)
    assert.match(seen[0].text, /--- Page 5 ---/)
    const kept = tables.lesson_sections.find((r) => r.section_id === 's2')!
    assert.equal(kept.status, 'complete')
    assert.deepEqual(kept.problems, [])
    const own = ownBox(String(kept.content))
    assert.ok(own)
    assert.deepEqual(citedPages(blockText(own)), [])
    assert.match(String(kept.content), /0\.46\$ \(p\. 5\)/)
  })

  test('still confused after an answer: the stronger model takes another way in, told which example is Lyceo’s own', async () => {
    const { askLyceo } = await import('../app/lib/server/lessons')
    const messages = [
      { id: 1, material_id: 7, role: 'student', content: 'What does phi mean here?', context: null, created_at: '2026-11-20T10:01:00Z' },
      { id: 2, material_id: 7, role: 'lyceo', content: 'It is the share of the prediction that feature i accounts for.', context: null, created_at: '2026-11-20T10:01:05Z' },
    ]
    const { db } = memoryDb({
      ...seed({ messages }),
      lesson_sections: [...seed().lesson_sections, { lesson_id: 5, section_id: 's2', content: repairSection(SECTION, 'Feature attribution'), status: 'complete', attempts: 1, problems: [], depth: 'medium' }],
    })
    const seen = fakeModels({ openai: [{ text: 'Picture the bill again: each friend’s share is what the total drops by when their dish is taken off.' }] })
    const out = await events(
      await askLyceo(db, USER, 7, { message: "I still don't get it", context: { sectionId: 's2', quote: 'Without the size it predicts' } }, clock),
    )
    assert.equal(out.at(-1)?.type, 'complete')
    assert.equal(seen.length, 1)
    assert.equal(seen[0].body.model, 'gpt-6.2-sol', 'escalation is unchanged')
    assert.match(seen[0].text, /take a different way in from the list above/)
    assert.match(seen[0].text, /What does phi mean here\?/, 'with the conversation so far')
    assert.match(seen[0].text, /\[example \(Lyceo's own, not the lecture's\): A price with two features\]/)
  })
})
