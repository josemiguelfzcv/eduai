import { appendFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkSection } from '../../app/lib/lesson-checks'
import type { LessonCache } from '../../app/lib/server/prompt-cache'
import { fakeProviders } from '../teach/fake'
import { assertLedgerCoversRuns, Ledger } from '../teach/ledger'
import { checkModels, modelClients, type CallRecord } from '../teach/models'
import { assertPricingFresh, priceOf } from '../teach/pricing'
import { privatePath } from '../teach/privacy'
import { CANNED_PLANS, FIGURE_SECTIONS } from './canned'
import { cannedAnswers, costPlan, evaluate, expectationFor, FIGURES_CEILING_USD, FIGURES_LIMITS, FIGURES_MARGIN_USD, keptFrom, LESSON_MODEL, measureFigures, type Evaluation, type Parts } from './harness'
import { MATERIALS, TAUGHT } from './materials'
import { lessonFiles, report, summary } from './report'
import { runSizes } from './sizes'

// The figures evaluation (Visual Intelligence). From the repository root:
//
//   npm run bench:figures -- checks     the checks on the hand-written sections (no model call, free)
//   npm run bench:figures -- dry        the whole harness with stand-in providers (free; output in a temp folder)
//   npm run bench:figures -- plan       what a paid run could cost at most, and what it is expected to cost
//   npm run bench:figures -- ledger     what paid runs have spent so far, against the ceiling
//   npm run bench:figures -- sizes <run folder>   what a run's plan and sections weigh, field by field (no model,
//                                       free; prints numbers and field names, never what a lesson says)
//   npm run bench:figures -- run --run-budget 2 --confirm-paid
//       options: --only normal-distribution,the-gradient   some lectures only
//                --skip controls,pairs,plans-off           leave parts out
//                --cache none | instructions               the prompt cache, as LYCEO_LESSON_CACHE sets it in the app
//
// A paid run spends against this evaluation's own ledger (bench/private/figures/ledger.jsonl), whose ceiling of
// USD 2 no flag can raise; it refuses to run in CI and writes only under bench/private/figures. Never run it without
// the owner's explicit approval of the spending. See README.md.

const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'bench', 'figures', 'run.ts'))) throw new Error('Run the figures evaluation from the repository root')
const PRIVATE = join(ROOT, 'bench', 'private', 'figures')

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

function lecturesFrom(a: Args): string[] | undefined {
  if (typeof a.only !== 'string') return undefined
  const wanted = a.only.split(',').map((s) => s.trim())
  const unknown = wanted.filter((id) => !MATERIALS.some((m) => m.id === id))
  if (unknown.length) throw new Error(`Unknown lecture: ${unknown.join(', ')}. Known: ${MATERIALS.map((m) => m.id).join(', ')}`)
  return wanted
}

function partsFrom(a: Args): Parts {
  const skip = typeof a.skip === 'string' ? a.skip.split(',').map((s) => s.trim()) : []
  const unknown = skip.filter((s) => !['controls', 'pairs', 'plans-off'].includes(s))
  if (unknown.length) throw new Error(`Unknown part to skip: ${unknown.join(', ')}. Parts: controls, pairs, plans-off`)
  return { controls: !skip.includes('controls'), pairs: !skip.includes('pairs'), plansOff: !skip.includes('plans-off') }
}

function cacheFrom(a: Args): LessonCache {
  if (a.cache === undefined) return 'implicit'
  if (a.cache === 'implicit' || a.cache === 'none' || a.cache === 'instructions') return a.cache
  throw new Error('--cache is implicit (the provider’s own caching, the default), none or instructions')
}

export function writeRun(outDir: string, e: Evaluation, ledgerUsd: number | null) {
  mkdirSync(join(outDir, 'lessons'), { recursive: true })
  writeFileSync(join(outDir, 'results.json'), `${JSON.stringify({ ...e, summary: summary(e) }, null, 2)}\n`)
  writeFileSync(join(outDir, 'report.md'), report(e, { ledgerUsd }))
  for (const file of lessonFiles(e)) writeFileSync(join(outDir, 'lessons', file.name), file.content)
}

export async function runAll(o: { ledger: Ledger; fetch?: typeof fetch; keys: { anthropicKey?: string; openaiKey?: string }; outDir: string; runId: string; dryRun: boolean; model: string; lectures?: string[]; parts?: Parts; cache?: LessonCache; log?: (line: string) => void }) {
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
    // A call is tried twice at most: an error response costs nothing and is worth one more try, while a call that
    // never answered is charged at its worst case, and a third would spend what nobody planned for.
    attempts: 2,
    runId: o.runId,
    model: o.model,
    records,
    cache: o.cache ?? 'implicit',
  }
  const result = await evaluate({ ctx, lectures: o.lectures, parts: o.parts, dryRun: o.dryRun, log: o.log })
  writeRun(o.outDir, result, o.dryRun ? null : o.ledger.spentUsd)
  return result
}

/** The checks on the hand-written sections: what the report's measures say about text whose answers are known. */
function checks() {
  for (const m of TAUGHT) {
    const lesson = keptFrom(CANNED_PLANS[m.id], m, true)
    for (const s of lesson.outline) {
      const text = FIGURE_SECTIONS[m.id]?.[s.title]
      if (!text) continue
      const result = checkSection(text, expectationFor(m, lesson, s.id, true))
      console.log(`${m.subject}: ${m.title}, ${s.id} “${s.title}”`)
      console.log(`  checks: ${result.ok ? 'pass' : `fail (${result.errors.map((e) => e.code).join(', ')})`}; warnings: ${result.warnings.map((w) => w.code).join(', ') || 'none'}`)
      for (const f of measureFigures(s.id, text)) {
        console.log(`  ${f.type}: ${f.wordsBefore} words before, ${f.wordsAfter} after; asked about before: ${f.asksBefore ? 'yes' : 'no'}; something to move: ${f.moves ? 'yes' : 'no'}; ${f.facts.stated} of ${f.facts.of} opening numbers stated`)
        for (const c of f.claims) console.log(`    the text says ${c.what} is ${c.said}; the figure computes ${c.computed}: ${c.verdict}`)
      }
    }
  }
}

export async function main(argv: string[]) {
  const [command] = argv
  const a = parseArgs(argv.slice(1))
  // A paid run's folder says so in its name: the ledger is checked against those folders before the next one.
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${command === 'run' ? 'paid' : 'dry'}-figures`
  const model = typeof a.model === 'string' ? a.model : LESSON_MODEL
  if (command === 'checks') return checks()
  if (command === 'sizes') {
    const dir = argv[1]
    if (!dir || dir.startsWith('--')) throw new Error('Give the folder of a run: npm run bench:figures -- sizes bench/private/figures/runs/<run>')
    for (const line of runSizes(dir)) console.log(line)
    return
  }
  if (command === 'dry') {
    const outDir = mkdtempSync(join(tmpdir(), 'lyceo-figures-dry-'))
    const fake = fakeProviders(cannedAnswers())
    const ledger = new Ledger(join(outDir, 'ledger.jsonl'), FIGURES_LIMITS, runId)
    await runAll({ ledger, fetch: fake.fetch, keys: { anthropicKey: 'dry-run', openaiKey: 'dry-run' }, outDir, runId, dryRun: true, model, lectures: lecturesFrom(a), parts: partsFrom(a), cache: cacheFrom(a), log: console.log })
    console.log(`\nA dry run: hand-written answers, no model. Report and lessons: ${outDir}`)
    return
  }
  if (command === 'plan') {
    priceOf(model)
    const c = costPlan(model, lecturesFrom(a), partsFrom(a))
    for (const l of c.lines) console.log(`${l.what.padEnd(52)} ${String(l.calls).padStart(2)} call(s)   at most USD ${l.worstUsd.toFixed(2).padStart(5)}   expected USD ${l.expectedUsd.toFixed(2)}`)
    console.log(`\n${c.calls} calls on ${model}. Expected: about USD ${c.expectedUsd.toFixed(2)}. If every call used all the output it is allowed: USD ${c.worstUsd.toFixed(2)}.`)
    console.log(`The ledger stops the run before USD ${FIGURES_CEILING_USD} is reached, whatever happens: each call's worst case is reserved before it is made, and USD ${FIGURES_MARGIN_USD.toFixed(2)} is kept free. A run that stops reports what it measured.`)
    console.log('Sizes are those of the hand-written plans; a model’s own plan may have a section more or fewer.')
    return
  }
  if (command === 'ledger') {
    const file = join(PRIVATE, 'ledger.jsonl')
    if (!existsSync(file)) return console.log(`Nothing has been spent: there is no ledger yet (${file}).`)
    const spent = new Ledger(file, FIGURES_LIMITS, 'reading').spentUsd
    console.log(`Spent so far: USD ${spent.toFixed(4)} of USD ${FIGURES_CEILING_USD} (USD ${FIGURES_MARGIN_USD.toFixed(2)} of it is never used). Left to spend: USD ${Math.max(0, FIGURES_CEILING_USD - FIGURES_MARGIN_USD - spent).toFixed(4)}.`)
    return
  }
  if (command === 'run') {
    if (a['confirm-paid'] !== true) throw new Error('A paid run needs --confirm-paid, and the owner’s approval of the spending. Run "plan" first.')
    if (process.env.GITHUB_ACTIONS || process.env.CI) throw new Error('Paid runs are refused in CI.')
    const budget = Number(a['run-budget'])
    if (!(budget > 0)) throw new Error('A paid run needs --run-budget USD, the most it may spend (the whole evaluation may spend USD 2).')
    assertPricingFresh()
    const keys = { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY }
    const available = await checkModels([model], keys)
    if (available.some((m) => !m.available)) throw new Error(`The model is not available to these keys: ${available.map((m) => `${m.model}: ${m.detail}`).join('; ')}`)
    const ledgerFile = privatePath(join(PRIVATE, 'ledger.jsonl'), { what: 'The figures evaluation’s ledger' })
    const outDir = privatePath(join(PRIVATE, 'runs', runId), { what: 'The figures evaluation’s run' })
    const ledger = new Ledger(ledgerFile, { ...FIGURES_LIMITS, runCapUsd: budget }, runId, { lock: true })
    try {
      // A ledger that counts less than earlier paid runs recorded was deleted or cut short: spending isn't reset that way.
      assertLedgerCoversRuns(ledger, join(PRIVATE, 'runs'))
      const result = await runAll({ ledger, keys, outDir, runId, dryRun: false, model, lectures: lecturesFrom(a), parts: partsFrom(a), cache: cacheFrom(a), log: console.log })
      console.log(`\nSpent in this run: USD ${summary(result).spentUsd.toFixed(4)}. The ledger stands at USD ${ledger.spentUsd.toFixed(4)} of USD ${FIGURES_CEILING_USD}.`)
      console.log(`Report and lessons (private, never committed): ${outDir}`)
    } finally {
      ledger.release()
    }
    return
  }
  console.log('Commands: checks, dry, plan, ledger, sizes, run. See bench/figures/README.md.')
}

if (process.argv[1]?.endsWith(join('bench', 'figures', 'run.ts')))
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
