import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cannedAnswers, costPlan, FIGURES_CEILING_USD, FIGURES_LIMITS, FIGURES_MARGIN_USD, LESSON_MODEL, NOTES } from '../bench/figures/harness'
import { CONTROLS, MATERIALS, TAUGHT } from '../bench/figures/materials'
import { lessonFiles, report, summary } from '../bench/figures/report'
import { main, runAll } from '../bench/figures/run'
import { fakeProviders } from '../bench/teach/fake'
import { Ledger } from '../bench/teach/ledger'
import { route } from '../app/lib/server/model-routing'
import { studentNotesText } from '../app/lib/server/prompts'
import { drawnFigures } from '../app/lib/lesson-checks'
import { parseSection } from '../app/lib/written-lesson'

// The figures evaluation's harness, run for free: stand-in providers answer with plans and sections written by hand,
// so what the harness measures can be checked against answers that are known. Nothing here calls a model.

const dry = async (o: { limits?: typeof FIGURES_LIMITS; lectures?: string[]; parts?: { controls: boolean; pairs: boolean; plansOff: boolean }; cache?: Parameters<typeof runAll>[0]['cache'] } = {}) => {
  const outDir = mkdtempSync(join(tmpdir(), 'lyceo-figures-test-'))
  const fake = fakeProviders(cannedAnswers())
  const ledger = new Ledger(join(outDir, 'ledger.jsonl'), o.limits ?? FIGURES_LIMITS, 'test-run')
  const result = await runAll({ ledger, fetch: fake.fetch, keys: { anthropicKey: 'dry', openaiKey: 'dry' }, outDir, runId: 'test-run', dryRun: true, model: LESSON_MODEL, lectures: o.lectures, parts: o.parts, cache: o.cache })
  return { result, outDir, ledger, calls: fake.calls }
}

describe('the figures evaluation, run without a model', () => {
  test('it teaches with the app’s lesson model and describes the student as the app does', () => {
    assert.equal(LESSON_MODEL, route('lesson-section', { LYCEO_AI_ROUTING: 'v2' }).model)
    assert.equal(LESSON_MODEL, route('lesson-plan', { LYCEO_AI_ROUTING: 'v2' }).model)
    assert.equal(NOTES, studentNotesText(null, []))
  })

  test('the whole evaluation: three lectures taught, their figure sections written both ways, three controls planned', async () => {
    const { result, outDir, calls } = await dry()
    assert.equal(result.stopped, null)
    const s = summary(result)
    assert.deepEqual(
      { plannedFigures: s.plannedFigures, fitting: s.fitting, controlPlans: s.controlPlans, controlFigures: s.controlFigures },
      { plannedFigures: 4, fitting: 4, controlPlans: 3, controlFigures: 0 },
    )
    assert.deepEqual(
      { figureSections: s.figureSections, figuresDrawn: s.figuresDrawn, figuresInvalid: s.figuresInvalid, setAside: s.setAside, unplanned: s.unplanned },
      { figureSections: 4, figuresDrawn: 4, figuresInvalid: 0, setAside: 0, unplanned: 0 },
    )
    assert.deepEqual({ claims: s.claims, contradictions: s.contradictions, figuresThatMove: s.figuresThatMove, askedBefore: s.askedBefore }, { claims: 6, contradictions: 0, figuresThatMove: 4, askedBefore: 4 })
    assert.deepEqual({ written: s.sectionsWritten, complete: s.sectionsComplete, inOneCall: s.sectionsInOneCall }, { written: 19, complete: 19, inOneCall: 19 })
    assert.equal(s.pairs, 4)
    assert.equal(s.planPairs, 3)
    // 9 plans, 19 sections with figures on, 4 written again without: one call each.
    assert.equal(calls.openai, 32)
    assert.equal(calls.anthropic, 0)
    // The same section written without a figure has the same words of teaching and no figure block.
    for (const without of result.sections.filter((x) => !x.figures)) {
      const withFigure = result.sections.find((x) => x.figures && x.lecture === without.lecture && x.section === without.section)!
      assert.equal(without.words, withFigure.words)
      assert.equal(without.blocks, 0)
      assert.deepEqual(without.planned, [], 'written with figures off, nothing is planned as far as its checks know')
      assert.ok(withFigure.promptChars > without.promptChars)
    }
    // Every call is on record with its cost, and the report's total is their sum.
    const records = readFileSync(join(outDir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { costUsd: number; model: string })
    assert.equal(records.length, 32)
    assert.ok(records.every((r) => r.model === LESSON_MODEL))
    assert.ok(Math.abs(records.reduce((n, r) => n + r.costUsd, 0) - s.spentUsd) < 1e-9)
    assert.deepEqual(readdirSync(outDir).sort(), ['calls.jsonl', 'ledger.jsonl', 'lessons', 'report.md', 'results.json'])
  })

  test('the report says it was a dry run, and states the numbers of its summary', async () => {
    const { result } = await dry({ lectures: ['binary-search-trees', 'hash-tables'] })
    const text = report(result)
    assert.match(text, /\*\*A dry run: every answer was written by hand .* and no model was called\.\*\*/)
    assert.match(text, /\| Binary search trees \| Computer Science \| taught \| 5 \| bst_search for “Binary search tree” \(s3\) \|/)
    assert.match(text, /\| Hash tables \| Computer Science \| control \(no figure fits\) \| 2 \| none \|/)
    assert.match(text, /Controls: 0 figure\(s\) planned across 1 lecture\(s\)/)
    assert.match(text, /Figures planned for the sections written: 1\. Drawn: 1\. Written but not drawable: 0\./)
    assert.match(text, /comparisons to search for 60 said 3, computed 3 \(5 with the second insertion order\) \(agrees\)/)
    assert.match(text, /on average over 1 pair\(s\)/)
    assert.doesNotMatch(text, /undefined|NaN/)
  })

  test('each lesson is written out as the reading preview opens it, with its figures in place', async () => {
    const { result, outDir } = await dry({ lectures: ['the-gradient'], parts: { controls: false, pairs: false, plansOff: false } })
    const files = lessonFiles(result)
    assert.deepEqual(files.map((f) => f.name), ['the-gradient.json', 'the-gradient.md'])
    const lesson = JSON.parse(readFileSync(join(outDir, 'lessons', 'the-gradient.json'), 'utf8'))
    assert.equal(lesson.lyceoGeneratedLesson, 1)
    assert.equal(lesson.title, 'The gradient')
    assert.equal(lesson.subject, 'Multivariable Calculus')
    assert.equal(lesson.sections.length, 7)
    assert.deepEqual(Object.keys(lesson.sections[0]), ['id', 'title', 'text'])
    assert.equal(lesson.sections.flatMap((s: { id: string; text: string }) => drawnFigures(parseSection(s.id, s.text))).length, 1)
    assert.match(files[1].content, /^# The gradient\n\nMATH 150/)
  })

  test('a run that reaches its budget stops there, keeps what it measured, and spends nothing more', async () => {
    // A section's worst case is about USD 0.22: with USD 0.35 to spend, the stand-ins' small costs soon leave too
    // little room for the next one, in the middle of a lesson.
    const { result, ledger, calls } = await dry({ limits: { capUsd: 0.4, marginUsd: 0.05 } })
    assert.match(result.stopped ?? '', /^the budget was reached/)
    assert.ok(result.sections.length >= 3 && result.sections.length < 19, `${result.sections.length} sections were written before it stopped`)
    assert.ok(result.sections.every((x) => x.status === 'complete'), 'the section that was refused is not recorded as a failure of the model')
    assert.ok(ledger.spentUsd <= 0.35 + 1e-9, 'under the cap less its margin')
    assert.equal(calls.openai, result.plans.length + result.sections.length, 'no call was made past the one that was refused')
    assert.match(report(result), /\*\*The run stopped early: the budget was reached/)
  })
})

describe('what a run weighs, field by field', () => {
  test('sizes reads a run’s own files and prints numbers and field names, never what a lesson says', async () => {
    const { result, outDir } = await dry({ lectures: ['binary-search-trees'], parts: { controls: false, pairs: false, plansOff: false } })
    const { runSizes } = await import('../bench/figures/sizes')
    const lines = runSizes(outDir)
    const text = lines.join('\n')
    assert.equal(result.cache, 'none', 'the default measures the uncached baseline')
    assert.match(lines[0], /^Run test-run · model gpt-6\.2-sol · prompt cache none$/)
    assert.match(text, /== binary-search-trees: the plan\ncall: input \d+ tokens \(plain \d+, written to cache \d+, read \d+\) · output \d+, of which reasoning \d+ · not reasoning \d+ · USD 0\.\d{6}/)
    assert.match(text, /kept plan: \d+ characters of JSON · \d\.\d\d characters to each token that was not reasoning · content \d+ characters, keys and punctuation \d+/)
    assert.match(text, /concepts \d+ in 5 \(\d+ each\): name \d+ · dependsOn \d+ · keyResult \d+ · mistakes \d+ · approach \d+ · lectureExample \d+ · figure \d+/)
    assert.match(text, /an empty example for 4 concepts and "none" for 4 figures/)
    assert.equal(lines.filter((l) => /^s\d · /.test(l)).length, 6)
    // The plan's own sentences and the sections' are in the run's files, and none of them is printed.
    const lesson = result.lessons['binary-search-trees']
    const said = [lesson.plan.orientation!.problem, lesson.plan.concepts[1].keyResult!, lesson.plan.concepts[0].name, lesson.outline[2].title, Object.values(lesson.sections)[2].slice(0, 60)]
    for (const sentence of said) assert.ok(!text.includes(sentence), sentence)
    assert.throws(() => runSizes(join(outDir, 'lessons')), /No results\.json and calls\.jsonl/)
  })

  test('an explicit implicit-cache comparator is recorded and labeled as such', async () => {
    const { result, outDir } = await dry({ lectures: ['binary-search-trees'], parts: { controls: false, pairs: false, plansOff: false }, cache: 'implicit' })
    const { runSizes } = await import('../bench/figures/sizes')
    assert.equal(result.cache, 'implicit')
    assert.match(runSizes(outDir)[0], /^Run test-run · model gpt-6\.2-sol · prompt cache implicit$/)
  })
})

describe('what a paid run may spend', () => {
  test('the ceiling is USD 2 for the whole evaluation, and the plan fits under it', () => {
    assert.equal(FIGURES_CEILING_USD, 2)
    assert.deepEqual(FIGURES_LIMITS, { capUsd: 2, marginUsd: FIGURES_MARGIN_USD })
    const plan = costPlan(LESSON_MODEL)
    assert.equal(plan.calls, 36)
    assert.ok(plan.expectedUsd > 0.8 && plan.expectedUsd < FIGURES_CEILING_USD - FIGURES_MARGIN_USD - 0.4, `expected USD ${plan.expectedUsd.toFixed(2)}, with room to spare`)
    assert.ok(plan.worstUsd > plan.expectedUsd)
    // One lecture alone, as a first run.
    const one = costPlan(LESSON_MODEL, ['binary-search-trees'], { controls: false, pairs: false, plansOff: false })
    assert.ok(one.expectedUsd < 0.35)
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
    await assert.rejects(main(['dry', '--only', 'no-such-lecture']), /Unknown lecture: no-such-lecture/)
    await assert.rejects(main(['dry', '--skip', 'everything']), /Unknown part to skip/)
  })

  test('its output folder is one git ignores, and nothing of the evaluation’s private output is tracked', () => {
    execFileSync('git', ['check-ignore', '-q', 'bench/private/figures/runs/x/report.md'], { cwd: process.cwd() })
    assert.equal(execFileSync('git', ['ls-files', '--', 'bench/private'], { cwd: process.cwd(), encoding: 'utf8' }).trim(), '')
  })
})

describe('the lectures of the evaluation', () => {
  test('three subjects, each with a lecture a figure fits and one none fits, all written for the benchmark', () => {
    assert.deepEqual(TAUGHT.map((m) => [m.subject, m.fits]), [['Probability', ['normal_distribution']], ['Computer Science', ['bst_search']], ['Multivariable Calculus', ['gradient_field']]])
    assert.deepEqual(CONTROLS.map((m) => [m.subject, m.fits]), [['Probability', []], ['Computer Science', []], ['Multivariable Calculus', []]])
    for (const m of MATERIALS) {
      assert.ok(m.pages.length >= 5 && m.skills.length >= 2)
      assert.ok(m.skills.every((s) => s.pages.every((n) => n >= 1 && n <= m.pages.length)))
    }
  })
})
