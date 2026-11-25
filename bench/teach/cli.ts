import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import { verifierFor, type SampleChecks } from './checks'
import { CONDITION_IDS, type ConditionId } from './conditions'
import { fakeProviders } from './fake'
import { Ledger, ledgerSummary, LedgerError } from './ledger'
import { loadMaterials, manifestSchema, syntheticMaterial, type Material } from './materials'
import { callModel, checkModels, modelClients, type CallRecord } from './models'
import { lyceoPages, syntheticPdf } from './pdf'
import { transcriptionCacheFile } from './pipeline'
import { estimateRun, type Cell } from './plan'
import { assertPricingFresh, CANDIDATES, MODELS, PRICING, priceOf } from './pricing'
import { readKey, scoreRatings, type ScoreBy } from './review'
import { cellsOf, isReusable, readRun, runExperiment, validatePhase, type Phase } from './runner'

// The teaching benchmark. See bench/teach/README.md.
//
//   npm run bench:teach -- plan  [--phase conditions|models|repeat ...] [--materials DIR | --assume-pages 25 ...]
//   npm run bench:teach -- dry
//   npm run bench:teach -- check-models
//   npm run bench:teach -- smoke --confirm-paid
//   npm run bench:teach -- run   --phase conditions --run-budget 7 --confirm-paid
//   npm run bench:teach -- run   --phase models --condition C [--baseline A] --reuse RUN --run-budget 7 --confirm-paid
//   npm run bench:teach -- run   --phase repeat --pairs C:claude-opus-5-5,C:gpt-6.2-sol --reuse RUN --reuse RUN2 --confirm-paid
//   npm run bench:teach -- ledger
//   npm run bench:teach -- score --run DIR [--by condition|model|config]

// Run from the repository root (npm run bench:teach).
const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'bench', 'teach', 'cli.ts'))) throw new Error('Run the teaching benchmark from the repository root')
const PRIVATE = join(ROOT, 'bench', 'private')
const DEFAULT_MATERIALS = join(PRIVATE, 'materials')
const PAID_LEDGER = join(PRIVATE, 'ledger.jsonl')
const CACHE = join(PRIVATE, 'cache')

/**
 * The approved ceiling for the whole experiment, across every paid run: an absolute limit, not a target. It can't be
 * raised from the command line; a larger budget needs a new approval and a change here.
 */
export const EXPERIMENT_CEILING_USD = 20
/** Kept free under the ceiling, so one call whose real cost beat its estimate still can't take the total past it. */
export const SAFETY_MARGIN_USD = 0.5
/** How recent a passing smoke test of every needed model must be before a paid run. */
const SMOKE_MAX_AGE_DAYS = 7

type Args = Record<string, string | string[] | true>

function parseArgs(argv: string[]) {
  const out: Args = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const next = argv[i + 1]
    const name = a.slice(2)
    const value: string | true = next !== undefined && !next.startsWith('--') ? next : true
    if (value !== true) i++
    const prev = out[name]
    // A repeated option (--reuse A --reuse B) collects its values.
    out[name] = prev === undefined || prev === true || value === true ? value : [...(Array.isArray(prev) ? prev : [prev]), value]
  }
  return out
}
const one = (v: Args[string] | undefined) => (Array.isArray(v) ? v.at(-1) : v)
const many = (v: Args[string] | undefined) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : [])
const list = (v: Args[string] | undefined) => many(v).flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean)
const str = (v: Args[string] | undefined, fallback: string) => {
  const x = one(v)
  return typeof x === 'string' ? x : fallback
}
const money = (n: number) => `USD ${n.toFixed(2)}`

/** A made-up lecture of a given size, for estimates before the real materials are chosen. */
async function assumedLecture(pages: number, chars: number, risky: number, id = 'assumed-lecture'): Promise<Material> {
  const sentence = 'The derivative of the moment generating function at zero gives the mean of the distribution. '
  const pdf = syntheticPdf(
    Array.from({ length: pages }, (_, i) => {
      const lines: string[] = [`Part ${i + 1}`]
      while (lines.join(' ').length < chars) lines.push(sentence.slice(0, 85))
      if (i < risky) lines.push('h', 'X', 'x')
      return { lines }
    }),
  )
  const base = await syntheticMaterial()
  const manifest = manifestSchema.parse({
    ...base.manifest,
    id,
    title: `A ${pages}-page lecture (assumed)`,
    skills: base.manifest.skills.map((s, i) => ({ ...s, pages: [Math.min(pages, 2 + i * 3), Math.min(pages, 3 + i * 3)] })),
    mistakes: [...base.manifest.mistakes, ...base.manifest.mistakes.map((m) => ({ ...m, id: `${m.id}b` }))],
  })
  return { manifest, pdf, pages: await lyceoPages(pdf) }
}

function phaseOptions(a: Args) {
  const phase = str(a.phase, 'conditions') as Phase
  const conditions = (phase === 'conditions' ? (list(a.conditions).length ? list(a.conditions) : CONDITION_IDS) : phase === 'models' ? [str(a.condition, '')] : []) as ConditionId[]
  const models = phase === 'conditions' ? [str(a.model, 'claude-sonnet-4-6')] : phase === 'models' ? (list(a.models).length ? list(a.models) : [...CANDIDATES]) : []
  const pairs = list(a.pairs).map((p) => {
    const [condition, model] = p.split(':')
    return { condition: condition as ConditionId, model }
  })
  return {
    phase,
    conditions,
    models,
    baseline: typeof one(a.baseline) === 'string' ? (str(a.baseline, '') as ConditionId) : undefined,
    pairs,
    replicates: Number(str(a.replicates, '1')),
    firstReplicate: a['first-replicate'] ? Number(str(a['first-replicate'], '2')) : undefined,
    transcribeModel: str(a['transcribe-model'], 'claude-sonnet-4-6'),
    verifier: str(a.verifier, 'auto'),
    maxTranscribedPages: Number(str(a['max-transcribed-pages'], '40')),
  }
}

/** Repetitions continue after the samples earlier runs already made of the same configurations. */
function withReplicates(o: ReturnType<typeof phaseOptions>, reuseDirs: string[]) {
  if (o.phase !== 'repeat' || o.firstReplicate) return o
  const made = reuseDirs.flatMap((d) => readRun(d).samples)
  const highest = Math.max(1, ...made.filter((s) => o.pairs.some((p) => p.condition === s.condition && p.model === s.model)).map((s) => s.replicate))
  return { ...o, firstReplicate: highest + 1 }
}

function neededModels(cells: Cell[], o: { transcribeModel: string; verifier: string }) {
  const needed = new Set(cells.map((c) => c.model))
  if (cells.some((c) => c.condition === 'D')) needed.add(o.transcribeModel)
  if (o.verifier !== 'none') for (const c of cells) needed.add(verifierFor(c.model, o.verifier === 'auto' ? undefined : o.verifier))
  return [...needed]
}

const paidLedgerView = () => new Ledger(PAID_LEDGER, { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }, 'view')

async function materialsFor(a: Args) {
  if (a['assume-pages']) {
    const n = Number(str(a['assume-materials'], '1'))
    return Promise.all(
      Array.from({ length: n }, (_, i) =>
        assumedLecture(Number(str(a['assume-pages'], '25')), Number(str(a['assume-chars'], '1100')), Number(str(a['assume-risky'], '8')), `assumed-lecture-${i + 1}`),
      ),
    )
  }
  return loadMaterials(str(a.materials, DEFAULT_MATERIALS))
}

const keyOf = (m: string, c: Cell) => `${m}/${c.condition}/${c.model}/r${c.replicate}`

async function plan(a: Args) {
  const reuseDirs = many(a.reuse).map((d) => resolve(d))
  const o = withReplicates(phaseOptions(a), reuseDirs)
  validatePhase(o)
  const materials = await materialsFor(a)
  const reused = new Set(reuseDirs.flatMap((d) => readRun(d).samples.filter(isReusable).map((s) => s.key)))
  const cells = cellsOf(o)
  const est = await estimateRun({
    cells,
    transcribeModel: o.transcribeModel,
    verifier: o.verifier,
    materials,
    maxTranscribedPages: o.maxTranscribedPages,
    skip: (m, c) => reused.has(keyOf(m, c)),
    cached: (m, page) => a['assume-transcribed'] === true || existsSync(transcriptionCacheFile(m, page, o.transcribeModel, CACHE)),
  })
  console.log(`Estimate for phase "${o.phase}" on ${materials.length} material(s):`)
  for (const l of est.lines)
    console.log(`  ${l.step.padEnd(11)} ${l.condition.padEnd(22)} ${l.model.padEnd(18)} ${String(l.calls).padStart(3)} calls  expected ${money(l.expectedUsd)}  at every limit ${money(l.ceilingUsd)}`)
  console.log(`Expected: ${money(est.expectedUsd)}. If every sample hit every limit (12 sections, all outputs full): ${money(est.ceilingUsd)}.`)
  console.log(
    `A sample starts only if its own ceiling with a usual plan fits in what is left (the largest here: ${money(est.largestStartUsd)}), so a run budget of about ${money(est.suggestedRunBudgetUsd)} lets every sample start if costs are as expected.`,
  )
  console.log(`Prices verified ${PRICING.verifiedOn}. Models needed: ${neededModels(cells, o).join(', ')}.`)
  if (existsSync(PAID_LEDGER)) {
    const l = paidLedgerView()
    console.log(`Spent so far: ${money(l.spentUsd)} of ${money(EXPERIMENT_CEILING_USD)}; available now ${money(l.availableUsd)} (keeping ${money(SAFETY_MARGIN_USD)} in reserve).`)
  } else console.log(`Nothing spent yet. Available: ${money(EXPERIMENT_CEILING_USD - SAFETY_MARGIN_USD)} of ${money(EXPERIMENT_CEILING_USD)} (keeping ${money(SAFETY_MARGIN_USD)} in reserve).`)
}

function assertPrivateDir(dir: string) {
  const rel = relative(PRIVATE, dir)
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`Outputs must stay under ${PRIVATE} (git-ignored); got ${dir}`)
  try {
    execFileSync('git', ['check-ignore', '-q', join(dir, 'probe')], { cwd: ROOT })
  } catch {
    throw new Error(`${dir} is not ignored by git; refusing to write private materials there`)
  }
}

export function paidPreflight(a: Args) {
  if (Object.keys(a).some((k) => /budget|approved|cap|ceiling/.test(k) && k !== 'run-budget'))
    throw new Error(`The experiment's ceiling is fixed at ${money(EXPERIMENT_CEILING_USD)} in bench/teach/cli.ts and can't be changed from the command line. Use --run-budget to give one run a smaller share.`)
  if (a['confirm-paid'] !== true) throw new Error('A paid call needs --confirm-paid. Run "plan" first to see its cost.')
  if (process.env.GITHUB_ACTIONS || process.env.CI)
    throw new Error('Paid runs are refused in CI: this repository is public, and its workflow logs and artifacts are too.')
  assertPricingFresh()
  assertPrivateDir(join(PRIVATE, 'runs'))
  return { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY }
}

/**
 * The smallest paid test: two tiny calls per model (a plain answer and a structured one), so the first real answers
 * prove that usage, finish reasons, service tiers and prices are read correctly before any real spending.
 */
export async function smoke(
  a: Args,
  opts: { fetch?: typeof fetch; ledgerFile?: string; keys?: { anthropicKey?: string; openaiKey?: string }; quiet?: boolean } = {},
) {
  const say = opts.quiet ? () => {} : (line: string) => console.log(line)
  const keys = opts.keys ?? paidPreflight(a)
  const models = list(a.models).length ? list(a.models) : [...CANDIDATES]
  for (const m of models) priceOf(m)
  if (!opts.fetch) {
    const available = await checkModels(models, keys)
    for (const m of available) say(`  ${m.model}: ${m.detail}`)
    if (available.some((m) => !m.available)) throw new Error('Not every model is available to these keys; nothing was run.')
  }
  const ledger = new Ledger(
    opts.ledgerFile ?? PAID_LEDGER,
    { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD },
    `${new Date().toISOString().replace(/[:.]/g, '-')}-smoke`,
    { lock: !opts.fetch },
  )
  const records: CallRecord[] = []
  const modelFor = modelClients({ ...keys, fetch: opts.fetch })
  const failures: string[] = []
  try {
    for (const model of models) {
      // A reasoning model gets more room for its reasoning on top of this (see outputRoom).
      const room = 64
      const ctx = { ledger, modelFor, record: (r: CallRecord) => records.push(r), sleep: opts.fetch ? async () => {} : undefined }
      const results = {
        plain: await callModel({ callId: `smoke/${model}/plain`, step: 'smoke', model, system: 'Reply with the single word OK.', prompt: 'Ready?', maxOutputTokens: room }, ctx),
        structured: await callModel(
          { callId: `smoke/${model}/structured`, step: 'smoke', model, system: 'Answer in the requested format.', prompt: 'Is 2 + 2 equal to 4?', maxOutputTokens: room, schema: z.object({ answer: z.boolean() }) },
          ctx,
        ),
      }
      for (const [label, r] of Object.entries(results)) {
        const rec = records.filter((x) => x.callId === `smoke/${model}/${label}`).at(-1)
        const ok = r.status === 'ok' && rec?.costUsd !== null && (rec?.tokens?.input ?? 0) > 0 && (rec?.tokens?.output ?? 0) > 0
        say(`  ${model} ${label}: ${r.status}, finish reason ${r.finishReason ?? '–'}, ${rec?.tokens?.input ?? 0} in / ${rec?.tokens?.output ?? 0} out (${rec?.tokens?.reasoning ?? 0} reasoning), USD ${(rec?.costUsd ?? 0).toFixed(6)}`)
        if (!ok) failures.push(`${model} ${label}: ${r.status}${r.error ? ` (${r.error})` : ''}`)
      }
    }
  } finally {
    ledger.release()
  }
  say(`Smoke test charged USD ${ledger.runSpentUsd.toFixed(6)}.`)
  if (failures.length) throw new Error(`The smoke test failed: ${failures.join('; ')}. No experiment should run until this is fixed.`)
  return ledger
}

/** A paid run needs a passing smoke test of every model it will call, from the last week. */
export function assertSmokeTested(models: string[], ledgerFile = PAID_LEDGER) {
  const view = new Ledger(ledgerFile, { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }, 'view')
  const since = Date.now() - SMOKE_MAX_AGE_DAYS * 86_400_000
  const passed = (model: string, kind: string) =>
    view.allEntries.some((e) => e.step === 'smoke' && e.callId === `smoke/${model}/${kind}` && e.status === 'ok' && e.costUsd !== null && Date.parse(e.at) >= since)
  const missing = models.filter((m) => !passed(m, 'plain') || !passed(m, 'structured'))
  if (missing.length) throw new Error(`Run "smoke --confirm-paid" first: no passing smoke test in the last ${SMOKE_MAX_AGE_DAYS} days for ${missing.join(', ')}.`)
}

async function run(a: Args) {
  const keys = paidPreflight(a)
  const reuseDirs = many(a.reuse).map((d) => resolve(d))
  const o = withReplicates(phaseOptions(a), reuseDirs)
  validatePhase(o)
  const cells = cellsOf(o)
  const models = neededModels(cells, o)
  assertSmokeTested(models)
  const available = await checkModels(models, keys)
  for (const m of available) console.log(`  ${m.model}: ${m.detail}`)
  if (available.some((m) => !m.available)) throw new Error('Not every model is available to these keys; nothing was run.')
  const materials = await loadMaterials(str(a.materials, DEFAULT_MATERIALS))
  const reused = new Set(reuseDirs.flatMap((d) => readRun(d).samples.filter(isReusable).map((s) => s.key)))
  const est = await estimateRun({
    cells,
    transcribeModel: o.transcribeModel,
    verifier: o.verifier,
    materials,
    maxTranscribedPages: o.maxTranscribedPages,
    skip: (m, c) => reused.has(keyOf(m, c)),
    cached: (m, page) => existsSync(transcriptionCacheFile(m, page, o.transcribeModel, CACHE)),
  })
  const runCap = a['run-budget'] !== undefined ? Number(str(a['run-budget'], '0')) : undefined
  if (runCap !== undefined && !(runCap > 0)) throw new Error('--run-budget must be a positive number of US dollars')
  const view = paidLedgerView()
  const room = Math.min(view.availableUsd, runCap ?? Infinity)
  console.log(`Expected cost: ${money(est.expectedUsd)} (every limit hit: ${money(est.ceilingUsd)}). Available: ${money(room)}; spent so far ${money(view.spentUsd)} of ${money(EXPERIMENT_CEILING_USD)}.`)
  if (est.expectedUsd > room) throw new Error('The expected cost is more than what is available; nothing was run. Narrow the run, or give it a larger --run-budget within the ceiling.')
  const result = await runExperiment({
    mode: 'paid',
    ...o,
    materials,
    outDir: join(PRIVATE, 'runs'),
    ledgerFile: PAID_LEDGER,
    limits: { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD, runCapUsd: runCap },
    cacheDir: CACHE,
    keys,
    reuseDirs,
    log: (line) => console.log(line),
  })
  finish(result)
}

function finish(result: Awaited<ReturnType<typeof runExperiment>>) {
  console.log(
    `\n${result.samples.length} samples (${result.samples.filter((s) => s.status === 'complete').length} complete${result.skipped.length ? `, ${result.skipped.length} not started for lack of budget` : ''}). Charged this run: USD ${result.ledger.runSpentUsd.toFixed(4)}; total USD ${result.ledger.spentUsd.toFixed(4)} of ${result.ledger.capUsd}.`,
  )
  if (result.stopped) console.log(`Stopped early: ${result.stopped}`)
  console.log(`Blind review: ${join(result.runDir, 'review', 'index.html')}`)
  console.log(`Ratings sheet: ${join(result.runDir, 'review', 'ratings.csv')}`)
  console.log(`Private report (names conditions and models; read after rating): ${join(result.runDir, 'report.md')}`)
}

async function dry(a: Args) {
  const materials = a.materials ? await loadMaterials(str(a.materials, '')) : [await syntheticMaterial()]
  const outDir = typeof one(a.out) === 'string' ? resolve(str(a.out, '')) : join(tmpdir(), 'lyceo-bench-dry')
  mkdirSync(outDir, { recursive: true })
  const fake = fakeProviders()
  const keys = { anthropicKey: 'dry-run', openaiKey: 'dry-run' }
  const ledgerFile = join(outDir, `ledger-${Date.now()}.jsonl`)
  const limits = { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }
  const common = { mode: 'dry' as const, materials, outDir, cacheDir: join(outDir, 'cache'), limits, keys, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile }
  console.log('Smoke test (fake):')
  await smoke(a, { fetch: fake.fetch, ledgerFile, keys })
  assertSmokeTested([...CANDIDATES], ledgerFile)
  const conditions = await runExperiment({ ...common, phase: 'conditions', conditions: CONDITION_IDS, models: ['claude-sonnet-4-6'], replicates: 1 })
  finish(conditions)
  const models = await runExperiment({ ...common, phase: 'models', conditions: ['D'], baseline: 'A', models: [...CANDIDATES], replicates: 1, reuseDirs: [conditions.runDir] })
  finish(models)
  const repeat = await runExperiment({
    ...common,
    phase: 'repeat',
    conditions: [],
    models: [],
    pairs: [
      { condition: 'D', model: 'claude-opus-5-5' },
      { condition: 'D', model: 'gpt-6.2-sol' },
    ],
    replicates: 1,
    firstReplicate: 2,
    reuseDirs: [conditions.runDir, models.runDir],
  })
  finish(repeat)
  console.log(`\nFake API calls: ${fake.calls.anthropic} Anthropic, ${fake.calls.openai} OpenAI, ${fake.calls.models} model checks. No real API was called.`)
}

async function score(a: Args) {
  const dir = resolve(str(a.run, ''))
  if (!existsSync(join(dir, 'key', 'key.json'))) throw new Error('Give the run folder with --run')
  const ratings = readFileSync(str(a.ratings, join(dir, 'review', 'ratings.csv')), 'utf8')
  const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) as { samples: { key: string; checks: SampleChecks }[] }
  const checks = new Map(summary.samples.map((s) => [s.key, s.checks]))
  const by = str(a.by, 'condition') as ScoreBy
  const { table, problems } = scoreRatings(ratings, readKey(join(dir, 'key', 'key.json')), checks, by)
  const f = (x: number | null) => (x === null ? '–' : x.toFixed(2))
  const md = [
    `| ${by} | Samples | Headline (correct, understanding, transfer) | Correct | Understanding | Transfer | Derivations | Examples | Mistakes | Faithful | Economy | Words | Spread between repetitions |`,
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...table.map(
      (r) =>
        `| ${r.group} | ${r.samples} | ${f(r.headline)} | ${f(r.mean.correct)} | ${f(r.mean.understanding)} | ${f(r.mean.transfer)} | ${f(r.mean.derivations)} | ${f(r.mean.examples)} | ${f(r.mean.misconceptions)} | ${f(r.mean.faithful)} | ${f(r.mean.economy)} | ${r.words} | ${f(r.spread)} |`,
    ),
  ].join('\n')
  writeFileSync(join(dir, `scores-by-${by}.md`), `${md}\n${problems.length ? `\nProblems:\n${problems.map((p) => `- ${p}`).join('\n')}\n` : ''}`)
  console.log(md)
  if (problems.length) console.log(`\n${problems.join('\n')}`)
}

function ledger() {
  if (!existsSync(PAID_LEDGER)) return console.log(`No paid spending yet. Ceiling ${money(EXPERIMENT_CEILING_USD)}.`)
  const view = paidLedgerView()
  const s = ledgerSummary(view.allEntries)
  console.log(
    `Spent ${money(s.totalUsd)} of ${money(EXPERIMENT_CEILING_USD)}; available ${money(view.availableUsd)} (keeping ${money(SAFETY_MARGIN_USD)} in reserve).` +
      (s.unmeasured ? ` ${s.unmeasured} call(s) couldn't be measured and were charged at their worst case.` : '') +
      (s.unsettled ? ` ${s.unsettled} call(s) were interrupted (or are in flight) and are counted at their worst case.` : ''),
  )
  for (const [title, rows] of [['By run', s.byRun], ['By model', s.byModel], ['By step', s.byStep]] as const) {
    console.log(`\n${title}:`)
    for (const [k, g] of rows) console.log(`  ${k.padEnd(48)} ${String(g.calls).padStart(4)} calls  ${money(g.usd)}`)
  }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  const a = parseArgs(rest)
  if (command === 'plan') return plan(a)
  if (command === 'dry') return dry(a)
  if (command === 'smoke') return void (await smoke(a))
  if (command === 'run') return run(a)
  if (command === 'score') return score(a)
  if (command === 'ledger') return ledger()
  if (command === 'check-models') {
    const models = list(a.models).length ? list(a.models) : [...CANDIDATES]
    for (const m of models) priceOf(m)
    const res = await checkModels(models, { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY })
    for (const r of res) console.log(`${r.model} (${MODELS[r.model].name}): ${r.detail}`)
    return
  }
  console.log('Commands: plan, dry, check-models, smoke, run, ledger, score. See bench/teach/README.md.')
}

if (process.argv[1]?.endsWith('cli.ts'))
  main().catch((err) => {
    console.error(process.env.BENCH_DEBUG && err instanceof Error ? err.stack : err instanceof Error ? err.message : err)
    process.exit(err instanceof LedgerError ? 2 : 1)
  })
