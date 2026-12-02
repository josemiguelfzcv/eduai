import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGeneratedLesson } from '../app/dev/reading/generated'
import { route } from '../app/lib/server/model-routing'
import { WRONG_HALF, WRONG_SUBTREE } from '../bench/adaptive/cohort'
import { TARGET } from '../bench/adaptive/course'
import {
  ADAPTIVE_CEILING_USD,
  ADAPTIVE_LIMITS,
  ADAPTIVE_MARGIN_USD,
  adaptiveReport,
  cannedAdaptiveAnswers,
  copiedShare,
  costPlan,
  DEFAULT_STUDENTS,
  LESSON_MODEL,
  MAX_SECTIONS,
  namedLectures,
  shortLessons,
  summaryOf,
  takenUpInNote,
  versionKey,
} from '../bench/adaptive/evaluate'
import { runCohort } from '../bench/adaptive/harness'
import { main, runAll } from '../bench/adaptive/run'
import { fakeProviders } from '../bench/teach/fake'
import { Ledger } from '../bench/teach/ledger'

// The evaluation with real models, run for free: stand-in providers answer with a plan and sections written by hand,
// so what the harness asks, measures and spends can be checked against answers that are known. Nothing here calls a
// model, and nothing here says anything about one.

const rehearse = async (o: { limits?: typeof ADAPTIVE_LIMITS; students?: string[]; baseline?: string[]; figures?: boolean; runId?: string } = {}) => {
  const outDir = mkdtempSync(join(tmpdir(), 'lyceo-adaptive-test-'))
  const students = o.students ?? DEFAULT_STUDENTS
  const fake = fakeProviders(await cannedAdaptiveAnswers(students, o.figures ?? true))
  // Every request is kept as it was sent, to see who was told what.
  const sent: string[] = []
  const fetcher = (async (input: unknown, init?: RequestInit) => {
    if (init?.body) sent.push(String(init.body))
    return fake.fetch(input as never, init)
  }) as typeof fetch
  const runId = o.runId ?? 'test-run'
  const ledger = new Ledger(join(outDir, 'ledger.jsonl'), o.limits ?? ADAPTIVE_LIMITS, runId)
  const result = await runAll({ ledger, fetch: fetcher, keys: { anthropicKey: 'dry', openaiKey: 'dry' }, outDir, runId, dryRun: true, model: LESSON_MODEL, students: o.students, baseline: o.baseline, figures: o.figures })
  return { result, outDir, ledger, calls: fake.calls, sent }
}

describe('the adaptive evaluation, run without a model', () => {
  test('it teaches with the app’s lesson model', () => {
    assert.equal(LESSON_MODEL, route('lesson-section', { LYCEO_AI_ROUTING: 'v2' }).model)
    assert.equal(LESSON_MODEL, route('lesson-plan', { LYCEO_AI_ROUTING: 'v2' }).model)
  })

  test('four students taught both ways: a plan for each from the engine, one plan for everybody as today', async () => {
    const { result, calls, sent } = await rehearse()
    assert.equal(result.stopped, null)
    assert.deepEqual(result.students, ['S0', 'S2', 'S3', 'S8'])
    assert.deepEqual(result.plans.map((p) => `${p.arm}:${p.student}`).sort(), ['adaptive:S0', 'adaptive:S2', 'adaptive:S3', 'adaptive:S8', 'baseline:all'])
    assert.ok(result.plans.every((p) => p.status === 'ok' && p.problems.length === 0))
    // Each lesson is written in order up to the section that teaches what decides a search's cost.
    for (const arm of ['adaptive', 'baseline'] as const)
      for (const id of result.students) {
        const mine = result.sections.filter((x) => x.arm === arm && x.student === id)
        assert.deepEqual(mine.map((x) => x.section), ['s1', 's2', 's3', 's4'], `${id} ${arm}`)
        assert.ok(mine.every((x) => x.status === 'complete' && x.attempts === 1))
        assert.equal(mine.at(-1)!.title, 'One Set of Keys, Two Search Costs')
      }
    // 5 plans and 32 sections, one call each, all on the lesson model's provider.
    assert.equal(calls.openai, 37)
    assert.equal(calls.anthropic, 0)
    assert.equal(sent.length, 37)
    // The engine's plans were told about each student; today's plan about nobody.
    const told = Object.fromEntries(result.plans.map((p) => [`${p.arm}:${p.student}`, p.briefChars]))
    assert.equal(told['baseline:all'], 0)
    assert.ok(told['adaptive:S2'] > told['adaptive:S0'] && told['adaptive:S3'] > told['adaptive:S0'])
    // What each plan decided is in the measures: more attention only where a difficulty is established.
    const plan = (id: string) => result.plans.find((p) => p.arm === 'adaptive' && p.student === id)!
    assert.deepEqual([plan('S0').attention.extra, plan('S8').attention.extra, plan('S0').confront, plan('S8').confront], [0, 0, 0, 0])
    assert.ok(plan('S2').attention.extra > 0 && plan('S2').confront > 0)
    assert.ok(plan('S3').attention.extra > 0 && plan('S3').confront > 0)
  })

  test('a student’s mistakes reach the engine’s requests for that student, and nobody else’s, and never today’s', async () => {
    const { sent } = await rehearse()
    const legacy = (body: string) => body.includes('What their answers so far show, skill by skill')
    const subtree = sent.filter((b) => b.includes(WRONG_SUBTREE))
    const half = sent.filter((b) => b.includes(WRONG_HALF))
    // S3's mistake: in the plan made for them, and in the section that traces a search.
    assert.ok(subtree.length >= 2, `${subtree.length} requests`)
    assert.ok(half.length >= 2, `${half.length} requests`)
    assert.ok(!subtree.some(legacy) && !half.some(legacy), 'a lesson written as today is never told a mistake')
    assert.ok(!subtree.some((b) => b.includes(WRONG_HALF)), 'two students’ mistakes are never in one request')
    // Today's sections are told a state for each of their skills, as they always were: the two sections of each
    // lesson that teach a skill, for four students.
    assert.equal(sent.filter(legacy).length, 8)
    // And the engine's sections are told the lecture is not a script, which today's never are.
    const own = (body: string) => body.includes('the lecture is not a script')
    assert.equal(sent.filter(own).length, 16)
    assert.ok(!sent.some((b) => own(b) && legacy(b)))
  })

  test('the section that the plan gave no figure draws one when the engine writes it, and none as today', async () => {
    const { result } = await rehearse({ students: ['S0'] })
    const costs = (arm: string) => result.sections.find((x) => x.arm === arm && x.title === 'One Set of Keys, Two Search Costs')!
    assert.deepEqual(costs('adaptive').figures, ['bst_search'])
    assert.deepEqual(costs('adaptive').figuresAdded, ['bst_search'])
    assert.deepEqual(costs('adaptive').warnings, [], 'a figure of a kind the plan opened is not a warning')
    assert.deepEqual(costs('baseline').figures, [])
    // And with figures off, nobody draws anything.
    const off = await rehearse({ students: ['S0'], figures: false })
    assert.ok(off.result.sections.every((x) => x.figures.length === 0))
    assert.ok(off.result.plans.every((p) => p.figures.length === 0))
  })

  test('the students also written as today are chosen, and are among those the engine teaches', async () => {
    const { result, calls } = await rehearse({ students: ['S0', 'S3', 'S2'], baseline: ['S0', 'S3'] })
    assert.deepEqual(Object.keys(result.lessons).sort(), ['S0-adaptive', 'S0-baseline', 'S2-adaptive', 'S3-adaptive', 'S3-baseline'])
    // 3 plans and 12 sections from the engine; 1 plan and 8 sections as today.
    assert.equal(calls.openai, 24)
    // Whole pairs first: the first student is finished both ways before the second is planned.
    const order = [...new Set(result.sections.map((x) => `${x.student}:${x.arm}`))]
    assert.deepEqual(order, ['S0:adaptive', 'S0:baseline', 'S3:adaptive', 'S3:baseline', 'S2:adaptive'])
    await assert.rejects(rehearse({ students: ['S0', 'S3'], baseline: ['S2'] }), /S2 is not among S0, S3/)
    await assert.rejects(rehearse({ students: ['S0', 'S0'] }), /named twice/)
  })

  test('a run that reaches its budget stops there, keeps what it measured, and spends nothing more', async () => {
    // A section's worst case is about USD 0.22: with USD 0.35 to spend, the stand-ins' small costs soon leave too
    // little room for the next one, in the middle of a lesson.
    const { result, ledger, calls } = await rehearse({ limits: { capUsd: 0.4, marginUsd: 0.05 } })
    assert.match(result.stopped ?? '', /^the budget was reached/)
    assert.ok(result.sections.length >= 3 && result.sections.length < 32, `${result.sections.length} sections were written before it stopped`)
    assert.ok(result.sections.every((x) => x.status === 'complete'), 'the section that was refused is not recorded as a failure of the model')
    assert.ok(ledger.spentUsd <= 0.35 + 1e-9, 'under the cap less its margin')
    assert.equal(calls.openai, result.plans.length + result.sections.length, 'no call was made past the one that was refused')
    const text = adaptiveReport(result, { ledgerUsd: null })
    assert.match(text, /\*\*Stopped early: the budget was reached/)
    // The lesson it stopped in is named, with what it had not reached yet.
    const short = shortLessons(result)
    assert.ok(short.length >= 1 && short.every((l) => l.why === 'budget'), JSON.stringify(short))
    assert.match(text, /## Lessons that ended before the section the run is about\n\n- S\d (adaptive|baseline): \d sections? written, none of them teaching skills? [\d, ]+: the run stopped there\./)
  })

  test('one lesson is compared with one lesson: each with the plan it was written from', async () => {
    const { result } = await rehearse({ students: ['S0', 'S3'] })
    const s = summaryOf(result)
    const plan = (arm: string, id: string) => result.plans.find((p) => p.arm === arm && p.student === id)!
    const sections = (arm: string, id: string) => result.sections.filter((x) => x.arm === arm && x.student === id).reduce((n, x) => n + x.costUsd, 0)
    // The engine's: each student's own plan and sections.
    const engine = (plan('adaptive', 'S0').costUsd + sections('adaptive', 'S0') + plan('adaptive', 'S3').costUsd + sections('adaptive', 'S3')) / 2
    assert.ok(Math.abs(s.adaptive.lessonCostUsd - engine) < 1e-9)
    assert.ok(Math.abs(s.adaptive.lessonCostUsd * 2 - s.adaptive.costUsd) < 1e-9)
    // Today's: the one plan counts for each lesson, as in the app, though the run pays for it once.
    const today = plan('baseline', 'all').costUsd + (sections('baseline', 'S0') + sections('baseline', 'S3')) / 2
    assert.ok(Math.abs(s.baseline.lessonCostUsd - today) < 1e-9)
    assert.ok(s.baseline.lessonCostUsd * 2 > s.baseline.costUsd)
    assert.ok(Math.abs(s.baseline.sectionCostUsd * 8 - (sections('baseline', 'S0') + sections('baseline', 'S3'))) < 1e-9)
    const text = adaptiveReport(result, { ledgerUsd: null })
    assert.ok(text.includes(`| Cost of one lesson as far as it was written, with its plan (mean) | USD ${s.baseline.lessonCostUsd.toFixed(4)} | USD ${s.adaptive.lessonCostUsd.toFixed(4)} |`))
    assert.ok(text.includes(`| Cost of one section (mean) | USD ${s.baseline.sectionCostUsd.toFixed(4)} | USD ${s.adaptive.sectionCostUsd.toFixed(4)} |`))
    // Every lesson reached the section the run is about: nothing to say.
    assert.deepEqual(shortLessons(result), [])
    assert.doesNotMatch(text, /Lessons that ended before/)
  })

  test('a lesson that ends before its target section is said to, with the reason', () => {
    const section = (arm: 'adaptive' | 'baseline', student: string, id: string, skillIds: number[], status: 'complete' | 'failed' = 'complete') => ({ arm, student, section: id, skillIds, status }) as never
    // One plan teaches the cost of a search in its sixth section; one section failed; one plan gave the skill to no
    // section; one lesson reached it; and the run stopped in the middle of the last lesson.
    const far = Array.from({ length: MAX_SECTIONS }, (_, i) => section('adaptive', 'S2', `s${i + 1}`, i === 4 ? [1, 2] : []))
    const failed = [section('baseline', 'S2', 's1', []), section('baseline', 'S2', 's2', [1, 2]), section('baseline', 'S2', 's3', [3], 'failed')]
    const unplanned = [section('adaptive', 'S3', 's1', []), section('adaptive', 'S3', 's2', [1, 2]), section('adaptive', 'S3', 's3', [4])]
    const whole = [section('baseline', 'S3', 's1', []), section('baseline', 'S3', 's2', [2, 3])]
    const cut = [section('adaptive', 'S8', 's1', []), section('adaptive', 'S8', 's2', [])]
    const all = [...far, ...failed, ...unplanned, ...whole, ...cut]
    assert.deepEqual(shortLessons({ students: ['S2', 'S3', 'S8'], sections: all, stopped: 'the budget was reached' }), [
      { arm: 'adaptive', student: 'S2', sections: MAX_SECTIONS, missing: [3], why: 'further on' },
      { arm: 'adaptive', student: 'S3', sections: 3, missing: [3], why: 'not planned' },
      { arm: 'adaptive', student: 'S8', sections: 2, missing: [2, 3], why: 'budget' },
      { arm: 'baseline', student: 'S2', sections: 3, missing: [3], why: 'failed' },
    ])
    // The same lessons in a run that was not stopped: the last one's plan simply never gets there.
    assert.equal(shortLessons({ students: ['S8'], sections: cut, stopped: null })[0].why, 'not planned')
  })
})

describe('what a reader is given', () => {
  test('each student’s two lessons, under names that don’t say how they were written, and a key that does', async () => {
    const { result, outDir } = await rehearse()
    const files = readdirSync(join(outDir, 'lessons')).sort()
    assert.deepEqual(files, result.students.flatMap((id) => [`${id}-A.json`, `${id}-A.md`, `${id}-B.json`, `${id}-B.md`]).sort())
    const key = JSON.parse(readFileSync(join(outDir, 'key.json'), 'utf8')) as Record<string, Record<string, string>>
    assert.deepEqual(key, versionKey(result))
    for (const id of result.students) {
      assert.deepEqual(Object.values(key[id]).sort(), ['adaptive', 'baseline'])
      for (const letter of ['A', 'B']) {
        const raw = readFileSync(join(outDir, 'lessons', `${id}-${letter}.json`), 'utf8')
        // Nothing in the file says which it is: not its name, its title, or its id.
        assert.doesNotMatch(raw.replace(/"text": "(?:[^"\\]|\\.)*"/g, ''), /adaptive|baseline/i)
        const read = readGeneratedLesson(raw)
        assert.ok(read.ok, 'the reading preview opens it')
        if (read.ok) {
          assert.equal(read.lesson.sections.length, 4)
          assert.match(read.lesson.title, new RegExp(`^Binary search trees: ${id}, version ${letter} \\(first 4 of 6 sections\\)$`))
        }
      }
    }
  })

  test('which lesson is "A" depends on the run and the student, not on how it was written', () => {
    const written = { sections: { s1: 'Text.' } }
    // S5 was planned and nothing of its lesson was written: it has no file, so no letter.
    const lessons = { 'S0-adaptive': written, 'S0-baseline': written, 'S3-adaptive': written, 'S3-baseline': written, 'S2-adaptive': written, 'S5-adaptive': { sections: {} } } as never
    const firsts = new Set<string>()
    for (let i = 0; i < 40; i++) {
      const key = versionKey({ runId: `run-${i}`, students: ['S0', 'S3', 'S2', 'S5'], lessons })
      assert.deepEqual(Object.values(key.S0).sort(), ['adaptive', 'baseline'])
      // A student taught one way has one lesson, and one nobody was taught has none.
      assert.deepEqual(key.S2, { A: 'adaptive' })
      assert.equal(key.S5, undefined)
      firsts.add(`${key.S0.A}/${key.S3.A}`)
    }
    assert.equal(firsts.size, 4, 'every order comes up')
    assert.deepEqual(versionKey({ runId: 'run-1', students: ['S0'], lessons }), versionKey({ runId: 'run-1', students: ['S0'], lessons }))
  })

  test('the report says it was a rehearsal, and states the numbers of its summary', async () => {
    const { result, outDir } = await rehearse({ students: ['S0', 'S3'] })
    const text = readFileSync(join(outDir, 'report.md'), 'utf8')
    const s = summaryOf(result)
    assert.match(text, /^# Adaptive Teaching Engine: dry run \(hand-written answers, no model\)/)
    assert.match(text, /Nothing here says anything about a model: every answer was written by hand\./)
    assert.doesNotMatch(text, /Spent in this run/)
    assert.ok(text.includes(`| Plans | ${s.baseline.plans} | ${s.adaptive.plans} |`))
    assert.ok(text.includes(`| Sections kept / written | ${s.baseline.kept} / ${s.baseline.sections} | ${s.adaptive.kept} / ${s.adaptive.sections} |`))
    assert.ok(text.includes(`| Figures drawn (added by a section) | ${s.baseline.figures} (${s.baseline.figuresAdded}) | ${s.adaptive.figures} (${s.adaptive.figuresAdded}) |`))
    assert.deepEqual([s.adaptive.plans, s.baseline.plans, s.adaptive.kept, s.baseline.kept, s.adaptive.figuresAdded, s.baseline.figuresAdded], [2, 1, 8, 8, 2, 0])
    // A figure a plan wanted and Lyceo has no kind for is listed once, with who wanted it.
    assert.match(text, /Figures a plan wanted that Lyceo has no kind for:\n- Deleting a key: .+ \(S0, S3\)/)
    // What the reader should look for, for each student, in the cohort's own words.
    assert.match(text, /- \*\*S3 Recurring error\.\*\* /)
    const saved = JSON.parse(readFileSync(join(outDir, 'results.json'), 'utf8')) as { summary: { spentUsd: number } }
    assert.equal(Number(saved.summary.spentUsd.toFixed(6)), Number(s.spentUsd.toFixed(6)))
  })
})

describe('what a count can say about a text', () => {
  const page = TARGET.pages[4].text

  test('how much of a text is the lecture’s own words', () => {
    assert.equal(copiedShare(page), 1)
    assert.equal(copiedShare('A librarian shelves returned books so that every later reader finds them quickly, wherever they look.'), 0)
    const half = `${page.split(' ').slice(0, 12).join(' ')} and then a librarian shelves returned books so that every later reader finds them quickly.`
    assert.ok(copiedShare(half) > 0.2 && copiedShare(half) < 0.8)
    assert.equal(copiedShare('Too short'), 0)
  })

  test('which earlier lectures a text names', () => {
    assert.deepEqual(namedLectures('Recall binary search on sorted arrays: one comparison halves what is left.'), ['Binary search on sorted arrays'])
    assert.deepEqual(namedLectures('In **Binary Trees and Recursion** every node had at most two children, as in binary search on sorted arrays.'), ['Binary search on sorted arrays', 'Binary trees and recursion'])
    assert.deepEqual(namedLectures('A binary search tree keeps its keys in order.'), [])
    // The lecture that comes later is never looked for: it must not be named at all.
    assert.deepEqual(namedLectures('Hash tables are another way.'), [])
  })

  test('a mistake is taken up when a warning box has its words, not when the prose merely mentions them', () => {
    const boxed = 'Search compares at each node.\n\n:::note A common mistake\nA search that descends into the wrong subtree has compared the keys the wrong way round.\n:::\n'
    const prose = 'A search that descends into the wrong subtree never finds its key.\n\n:::note A common mistake\nChecking only the children of a node.\n:::\n'
    assert.equal(takenUpInNote(boxed, WRONG_SUBTREE), true)
    assert.equal(takenUpInNote(prose, WRONG_SUBTREE), false)
    assert.equal(takenUpInNote(boxed, WRONG_HALF), false)
    // A verb without its final s is the same word; one word of the four is not the mistake.
    assert.equal(takenUpInNote(':::note Careful\nIt is easy to descend into the wrong subtree here.\n:::\n', WRONG_SUBTREE), true)
    assert.equal(takenUpInNote(':::note Careful\nThe left subtree holds the smaller keys.\n:::\n', WRONG_SUBTREE), false)
    // A box of another kind is not a warning.
    assert.equal(takenUpInNote(':::definition Search\nA search descends into the wrong subtree when it compares the wrong way.\n:::\n', WRONG_SUBTREE), false)
    assert.equal(takenUpInNote(boxed, ''), false)
  })
})

describe('what a paid run may spend', () => {
  test('the ceiling is USD 2 for the whole evaluation, and the default run fits under it with room', async () => {
    assert.equal(ADAPTIVE_CEILING_USD, 2)
    assert.deepEqual(ADAPTIVE_LIMITS, { capUsd: 2, marginUsd: ADAPTIVE_MARGIN_USD })
    const run = await runCohort()
    const plan = costPlan(run, LESSON_MODEL, { students: DEFAULT_STUDENTS })
    // 4 plans and 16 sections from the engine, 1 plan and 16 sections as today, and the rewrites allowed for.
    assert.deepEqual(plan.lines.map((l) => l.calls), [4, 16, 1, 16, 6])
    assert.ok(plan.expectedUsd > 0.8 && plan.expectedUsd < ADAPTIVE_CEILING_USD - ADAPTIVE_MARGIN_USD - 0.4, `expected USD ${plan.expectedUsd.toFixed(2)}, with room to spare`)
    assert.ok(plan.worstUsd > plan.expectedUsd)
    assert.equal(Number(plan.expectedUsd.toFixed(6)), Number(plan.lines.reduce((n, l) => n + l.expectedUsd, 0).toFixed(6)))
    // Two students, as a first run.
    assert.ok(costPlan(run, LESSON_MODEL, { students: ['S0', 'S3'] }).expectedUsd < 0.75)
    // Three taught by the engine, two of them also as today.
    const some = costPlan(run, LESSON_MODEL, { students: ['S0', 'S2', 'S3'], baseline: ['S0', 'S3'] })
    assert.deepEqual(some.lines.map((l) => l.calls), [3, 12, 1, 8, 4])
    assert.ok(some.expectedUsd > 0 && some.expectedUsd < plan.expectedUsd)
    // One lesson up to the first section that teaches a skill, when that is all that is asked for.
    assert.deepEqual(costPlan(run, LESSON_MODEL, { students: ['S0'], skills: [1] }).lines.map((l) => l.calls), [1, 3, 1, 3, 1])
  })

  test('a paid run is refused without the confirmation, without a budget, and in CI; nothing is spent or written', async () => {
    const before = process.env.CI
    try {
      delete process.env.CI
      delete process.env.GITHUB_ACTIONS
      await assert.rejects(main(['run']), /needs --confirm-paid, and the owner’s approval/)
      await assert.rejects(main(['run', '--confirm-paid']), /needs --run-budget USD/)
      process.env.CI = 'true'
      await assert.rejects(main(['run', '--confirm-paid', '--run-budget', '2']), /Paid runs are refused in CI/)
    } finally {
      if (before === undefined) delete process.env.CI
      else process.env.CI = before
    }
    await assert.rejects(main(['rehearse', '--students', 'S0,S99']), /S99/)
    await assert.rejects(main(['plan', '--students', 'nobody']), /nobody/)
  })

  test('its output folder is one git ignores, and nothing of the evaluation’s private output is tracked', () => {
    execFileSync('git', ['check-ignore', '-q', 'bench/private/adaptive/runs/x/report.md'], { cwd: process.cwd() })
    execFileSync('git', ['check-ignore', '-q', 'bench/private/adaptive/ledger.jsonl'], { cwd: process.cwd() })
    assert.equal(execFileSync('git', ['ls-files', '--', 'bench/private'], { cwd: process.cwd(), encoding: 'utf8' }).trim(), '')
  })
})
