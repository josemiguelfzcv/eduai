import { appendFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeProviders } from '../teach/fake'
import { assertLedgerCoversRuns, Ledger } from '../teach/ledger'
import { checkModels, modelClients, type CallRecord } from '../teach/models'
import { assertPricingFresh, priceOf } from '../teach/pricing'
import { privatePath } from '../teach/privacy'
import { COHORT, student } from './cohort'
import {
  ADAPTIVE_CEILING_USD,
  ADAPTIVE_LIMITS,
  ADAPTIVE_MARGIN_USD,
  adaptiveLessonFiles,
  adaptiveReport,
  cannedAdaptiveAnswers,
  costPlan,
  DEFAULT_STUDENTS,
  evaluateAdaptive,
  LESSON_MODEL,
  summaryOf,
  versionKey,
  type AdaptiveEvaluation,
} from './evaluate'
import { dryRun, report, runCohort } from './harness'

// The Adaptive Teaching Engine's evaluation. From the repository root:
//
//   npm run bench:adaptive -- dry                 the cohort S0 to S8 through the app's own loaders and request
//                                                 builders, held to the seven properties (no model call, free)
//   npm run bench:adaptive -- show S3 [section]   what the planner, and each section (or one), would be told about
//                                                 one student of the cohort (free; nobody in the cohort is a person)
//   npm run bench:adaptive -- rehearse            the evaluation with real models, run on stand-in providers with
//                                                 hand-written answers (free; output in a temp folder)
//   npm run bench:adaptive -- plan                what the evaluation with real models could cost (free)
//   npm run bench:adaptive -- ledger              what paid runs have spent so far, against the ceiling
//   npm run bench:adaptive -- run --run-budget 2 --confirm-paid
//       options: --students S0,S2,S3,S8   the students taught by the engine (the first is the control)
//                --baseline S0,S3          the students also taught as lessons are written today (default: all of them)
//                --figures off             without interactive figures
//
// A paid run spends against this evaluation's own ledger (bench/private/adaptive/ledger.jsonl), whose ceiling of
// USD 2 no flag can raise; it refuses to run in CI and writes only under bench/private/adaptive. Never run it without
// the owner's explicit approval of the spending. See README.md.

const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'bench', 'adaptive', 'run.ts'))) throw new Error('Run the adaptive evaluation from the repository root')
const PRIVATE = join(ROOT, 'bench', 'private', 'adaptive')

type Args = Record<string, string | true>
function parseArgs(argv: string[]) {
  const out: Args = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    const next = argv[i + 1]
    out[argv[i].slice(2)] = next && !next.startsWith('--') ? (i++, next) : true
  }
  return out
}

function studentsFrom(a: Args, name: string): string[] | undefined {
  const raw = a[name]
  if (typeof raw !== 'string') return undefined
  const wanted = raw.split(',').map((x) => x.trim()).filter(Boolean)
  wanted.forEach(student)
  return wanted
}

export function writeRun(outDir: string, e: AdaptiveEvaluation, ledgerUsd: number | null) {
  mkdirSync(join(outDir, 'lessons'), { recursive: true })
  writeFileSync(join(outDir, 'results.json'), `${JSON.stringify({ ...e, summary: summaryOf(e) }, null, 2)}\n`)
  writeFileSync(join(outDir, 'report.md'), adaptiveReport(e, { ledgerUsd }))
  for (const file of adaptiveLessonFiles(e)) writeFileSync(join(outDir, 'lessons', file.name), file.content)
  // Which lesson was written how: kept beside the lessons, not in them, so they can be read without knowing.
  writeFileSync(join(outDir, 'key.json'), `${JSON.stringify(versionKey(e), null, 2)}\n`)
}

export async function runAll(o: { ledger: Ledger; fetch?: typeof fetch; keys: { anthropicKey?: string; openaiKey?: string }; outDir: string; runId: string; dryRun: boolean; model: string; students?: string[]; baseline?: string[]; figures?: boolean; log?: (line: string) => void }) {
  const records: CallRecord[] = []
  mkdirSync(o.outDir, { recursive: true })
  const ctx = {
    ledger: o.ledger,
    modelFor: modelClients({ ...o.keys, fetch: o.fetch }),
    // Each call is written down as it finishes, so a run that is interrupted still shows what it spent.
    record: (r: CallRecord) => {
      records.push(r)
      appendFileSync(join(o.outDir, 'calls.jsonl'), `${JSON.stringify(r)}\n`)
    },
    sleep: o.dryRun ? async () => {} : undefined,
    // A call is tried twice at most: a call that never answered is charged at its worst case, and a third would
    // spend what nobody planned for.
    attempts: 2,
    runId: o.runId,
    model: o.model,
    records,
  }
  const result = await evaluateAdaptive({ ctx, students: o.students, baseline: o.baseline, figures: o.figures, dryRun: o.dryRun, log: o.log })
  writeRun(o.outDir, result, o.dryRun ? null : o.ledger.spentUsd)
  return result
}

export async function main(argv: string[]) {
  const [command, ...rest] = argv
  const a = parseArgs(rest)
  const figures = a.figures !== 'off'
  // A paid run's folder says so in its name: the ledger is checked against those folders before the next one.
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${command === 'run' ? 'paid' : 'dry'}-adaptive`
  const model = typeof a.model === 'string' ? a.model : LESSON_MODEL
  if (command === 'dry') {
    const run = await runCohort({ figures })
    console.log(report(run))
    const failed = run.flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${r.dry.student.id}: ${c.what}`))
    if (failed.length) {
      console.error(`\n${failed.length} check(s) failed.`)
      process.exitCode = 1
    } else console.log(`\nAll ${run.length * run[0].checks.length} checks passed for ${run.length} students.`)
    return
  }
  if (command === 'show') {
    const s = student(rest[0] ?? '')
    const dry = await dryRun(s, { figures })
    const only = rest[1] && !rest[1].startsWith('--') ? rest[1] : null
    if (!only) {
      console.log(`=== ${s.id} ${s.name}: what the planner is told ===\n`)
      console.log(dry.adaptive.brief)
      console.log(`\n=== what the plan decided, as it is kept (a hand-written plan stands in for the planner) ===\n`)
      for (const c of dry.lesson.plan.concepts)
        console.log(`- ${c.name}: attention ${c.attention ?? 'standard'}${c.attentionWhy ? ` (${c.attentionWhy})` : ''}; builds on ${(c.buildsOn ?? []).join(', ') || 'nothing earlier'}; confronts ${(c.confront ?? []).map((m) => `"${m}"`).join(', ') || 'nothing'}`)
    }
    for (const sec of dry.sections.filter((x) => !only || x.id === only)) console.log(`\n=== ${sec.id} "${sec.title}": what the section is told ===\n\n${sec.brief}`)
    return
  }
  if (command === 'rehearse') {
    const students = studentsFrom(a, 'students') ?? DEFAULT_STUDENTS
    const outDir = mkdtempSync(join(tmpdir(), 'lyceo-adaptive-dry-'))
    const fake = fakeProviders(await cannedAdaptiveAnswers(students, figures))
    const ledger = new Ledger(join(outDir, 'ledger.jsonl'), ADAPTIVE_LIMITS, runId)
    await runAll({ ledger, fetch: fake.fetch, keys: { anthropicKey: 'dry-run', openaiKey: 'dry-run' }, outDir, runId, dryRun: true, model, students, baseline: studentsFrom(a, 'baseline'), figures, log: console.log })
    console.log(`\nA rehearsal: hand-written answers, no model, nothing spent. Lessons (A and B for each student), key.json and report.md: ${outDir}`)
    return
  }
  if (command === 'plan') {
    priceOf(model)
    const students = studentsFrom(a, 'students') ?? DEFAULT_STUDENTS
    const c = costPlan(await runCohort({ figures }), model, { students, baseline: studentsFrom(a, 'baseline') })
    for (const l of c.lines) console.log(`${l.what.padEnd(52)} ${String(l.calls).padStart(2)} call(s)   at most USD ${l.worstUsd.toFixed(2).padStart(5)}   expected USD ${l.expectedUsd.toFixed(2)}`)
    console.log(`\n${c.calls} calls on ${model} for ${students.join(', ')}. Expected: about USD ${c.expectedUsd.toFixed(2)}. If every call used all the output it is allowed: USD ${c.worstUsd.toFixed(2)}.`)
    console.log(`The ledger stops the run before USD ${ADAPTIVE_CEILING_USD} is reached, whatever happens: each call's worst case is reserved before it is made, and USD ${ADAPTIVE_MARGIN_USD.toFixed(2)} is kept free. A run that stops reports what it measured.`)
    console.log('Sizes are those of the hand-written plan; a model’s own plan may have a section more or fewer.')
    return
  }
  if (command === 'ledger') {
    const file = join(PRIVATE, 'ledger.jsonl')
    if (!existsSync(file)) return console.log(`Nothing has been spent: there is no ledger yet (${file}).`)
    const spent = new Ledger(file, ADAPTIVE_LIMITS, 'reading').spentUsd
    console.log(`Spent so far: USD ${spent.toFixed(4)} of USD ${ADAPTIVE_CEILING_USD} (USD ${ADAPTIVE_MARGIN_USD.toFixed(2)} of it is never used). Left to spend: USD ${Math.max(0, ADAPTIVE_CEILING_USD - ADAPTIVE_MARGIN_USD - spent).toFixed(4)}.`)
    return
  }
  if (command === 'run') {
    if (a['confirm-paid'] !== true) throw new Error('A paid run needs --confirm-paid, and the owner’s approval of the spending. Run "plan" first.')
    if (process.env.GITHUB_ACTIONS || process.env.CI) throw new Error('Paid runs are refused in CI.')
    const budget = Number(a['run-budget'])
    if (!(budget > 0)) throw new Error(`A paid run needs --run-budget USD, the most it may spend (the whole evaluation may spend USD ${ADAPTIVE_CEILING_USD}).`)
    assertPricingFresh()
    const keys = { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY }
    const available = await checkModels([model], keys)
    if (available.some((m) => !m.available)) throw new Error(`The model is not available to these keys: ${available.map((m) => `${m.model}: ${m.detail}`).join('; ')}`)
    const ledgerFile = privatePath(join(PRIVATE, 'ledger.jsonl'), { what: 'The adaptive evaluation’s ledger' })
    const outDir = privatePath(join(PRIVATE, 'runs', runId), { what: 'The adaptive evaluation’s run' })
    const ledger = new Ledger(ledgerFile, { ...ADAPTIVE_LIMITS, runCapUsd: budget }, runId, { lock: true })
    try {
      // A ledger that counts less than earlier paid runs recorded was deleted or cut short: spending isn't reset that way.
      assertLedgerCoversRuns(ledger, join(PRIVATE, 'runs'))
      const result = await runAll({ ledger, keys, outDir, runId, dryRun: false, model, students: studentsFrom(a, 'students'), baseline: studentsFrom(a, 'baseline'), figures, log: console.log })
      console.log(`\nSpent in this run: USD ${summaryOf(result).spentUsd.toFixed(4)}. The ledger stands at USD ${ledger.spentUsd.toFixed(4)} of USD ${ADAPTIVE_CEILING_USD}.`)
      console.log(`Private, never committed: ${outDir}`)
      console.log('Read the lessons first (lessons/<student>-A and -B, in the reading preview): key.json and report.md say which was written how.')
    } finally {
      ledger.release()
    }
    return
  }
  console.log(`Commands: dry, show <student> [section], rehearse, plan, ledger, run. Students: ${COHORT.map((s) => s.id).join(', ')}. See bench/adaptive/README.md.`)
}

if (process.argv[1]?.endsWith(join('bench', 'adaptive', 'run.ts')))
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
