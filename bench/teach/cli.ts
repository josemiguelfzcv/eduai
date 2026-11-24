import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { CONDITION_IDS, type ConditionId } from './conditions'
import { fakeProviders } from './fake'
import { loadMaterials, manifestSchema, syntheticMaterial, type Material } from './materials'
import { checkModels } from './models'
import { syntheticPdf } from './pdf'
import { estimateRun } from './plan'
import { assertPricingFresh, CANDIDATES, MODELS, PRICING, priceOf } from './pricing'
import { readKey, scoreRatings } from './review'
import { runExperiment, validatePhase, type Phase } from './runner'
import { verifierFor, type SampleChecks } from './checks'
import { lyceoPages } from './pdf'

// The teaching benchmark. See bench/teach/README.md.
//
//   npm run bench:teach -- plan [--materials DIR | --assume-pages 25 --assume-chars 1100 --assume-risky 8]
//   npm run bench:teach -- dry
//   npm run bench:teach -- check-models
//   npm run bench:teach -- run --phase conditions --model claude-sonnet-4-6 --budget 15 --confirm-paid
//   npm run bench:teach -- run --phase models --condition C --budget 15 --confirm-paid
//   npm run bench:teach -- score --run DIR [--by condition|model]

// Run from the repository root (npm run bench:teach).
const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'bench', 'teach', 'cli.ts'))) throw new Error('Run the teaching benchmark from the repository root')
const PRIVATE = join(ROOT, 'bench', 'private')
const DEFAULT_MATERIALS = join(PRIVATE, 'materials')
const PAID_LEDGER = join(PRIVATE, 'ledger.jsonl')
/** The budget approved for the first comparison. A larger cap needs an explicit flag. */
const APPROVED_USD = 15

function args(argv: string[]) {
  const out: Record<string, string | true> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      out[a.slice(2)] = next
      i++
    } else out[a.slice(2)] = true
  }
  return out
}
const list = (v: string | true | undefined) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : [])
const str = (v: string | true | undefined, fallback: string) => (typeof v === 'string' ? v : fallback)

/** A made-up lecture of a given size, for estimates before the real materials are chosen. */
async function assumedLecture(pages: number, chars: number, risky: number): Promise<Material> {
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
    id: 'assumed-lecture',
    title: `A ${pages}-page lecture (assumed)`,
    skills: base.manifest.skills.map((s, i) => ({ ...s, pages: [Math.min(pages, 2 + i * 3), Math.min(pages, 3 + i * 3)] })),
    mistakes: [...base.manifest.mistakes, ...base.manifest.mistakes.map((m) => ({ ...m, id: `${m.id}b` }))],
  })
  return { manifest, pdf, pages: await lyceoPages(pdf) }
}

function phaseOptions(a: Record<string, string | true>) {
  const phase = str(a.phase, 'conditions') as Phase
  if (phase !== 'conditions' && phase !== 'models') throw new Error('--phase is "conditions" or "models"')
  const conditions = (phase === 'conditions' ? list(a.conditions).length ? list(a.conditions) : CONDITION_IDS : [str(a.condition, '')]) as ConditionId[]
  const models = phase === 'conditions' ? [str(a.model, 'claude-sonnet-4-6')] : list(a.models).length ? list(a.models) : [...CANDIDATES]
  const o = {
    phase,
    conditions,
    models,
    transcribeModel: str(a['transcribe-model'], 'claude-sonnet-4-6'),
    verifier: str(a.verifier, 'auto'),
    maxTranscribedPages: Number(str(a['max-transcribed-pages'], '40')),
  }
  validatePhase(o)
  return o
}

function neededModels(o: ReturnType<typeof phaseOptions>) {
  const needed = new Set(o.models)
  if (o.conditions.includes('D')) needed.add(o.transcribeModel)
  if (o.verifier !== 'none') for (const m of o.models) needed.add(verifierFor(m, o.verifier === 'auto' ? undefined : o.verifier))
  return [...needed]
}

const money = (n: number) => `USD ${n.toFixed(2)}`

async function plan(a: Record<string, string | true>) {
  const o = phaseOptions(a)
  const materials = a['assume-pages']
    ? [await assumedLecture(Number(a['assume-pages']), Number(str(a['assume-chars'], '1100')), Number(str(a['assume-risky'], '8')))]
    : await loadMaterials(str(a.materials, DEFAULT_MATERIALS))
  const copies = Number(str(a['assume-materials'], '1'))
  const est = await estimateRun({ ...o, materials })
  console.log(`Estimate for phase "${o.phase}": ${o.conditions.join(', ')} × ${o.models.join(', ')}, ${materials.length * copies} material(s)`)
  for (const l of est.lines)
    console.log(`  ${l.step.padEnd(11)} ${l.condition.padEnd(22)} ${l.model.padEnd(18)} ${String(l.calls * copies).padStart(3)} calls  expected ${money(l.expectedUsd * copies)}  ceiling ${money(l.ceilingUsd * copies)}`)
  console.log(`Expected: ${money(est.expectedUsd * copies)}. Ceiling if every call used its whole output limit: ${money(est.ceilingUsd * copies)}.`)
  console.log(`Prices verified ${PRICING.verifiedOn}. Models needed: ${neededModels(o).join(', ')}.`)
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

async function run(a: Record<string, string | true>) {
  const o = phaseOptions(a)
  if (a['confirm-paid'] !== true) throw new Error('A paid run needs --confirm-paid. Run "plan" first to see its cost.')
  if (process.env.GITHUB_ACTIONS || process.env.CI)
    throw new Error('Paid runs are refused in CI: this repository is public, and its workflow logs and artifacts are too.')
  assertPricingFresh()
  const cap = Number(a.budget)
  if (!(cap > 0)) throw new Error('Give the budget cap in US dollars with --budget')
  if (cap > APPROVED_USD && a['approved-above-15'] !== true)
    throw new Error(`The approved budget is USD ${APPROVED_USD}. A larger cap needs --approved-above-15, after approval.`)
  const keys = { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY }
  const models = neededModels(o)
  const available = await checkModels(models, keys)
  for (const m of available) console.log(`  ${m.model}: ${m.detail}`)
  if (available.some((m) => !m.available)) throw new Error('Not every model is available to these keys; nothing was run.')
  const outDir = join(PRIVATE, 'runs')
  assertPrivateDir(outDir)
  const materials = await loadMaterials(str(a.materials, DEFAULT_MATERIALS))
  const est = await estimateRun({ ...o, materials })
  console.log(`Expected cost: ${money(est.expectedUsd)} (ceiling ${money(est.ceilingUsd)}). Cap: ${money(cap)} across all paid runs.`)
  const result = await runExperiment({
    mode: 'paid',
    ...o,
    materials,
    outDir,
    ledgerFile: PAID_LEDGER,
    cacheDir: join(PRIVATE, 'cache'),
    capUsd: cap,
    keys,
    reuseDir: typeof a.reuse === 'string' ? resolve(a.reuse) : undefined,
    log: (line) => console.log(line),
  })
  finish(result)
}

function finish(result: Awaited<ReturnType<typeof runExperiment>>) {
  const charged = result.ledger.runEntries.reduce((s, e) => s + e.chargedUsd, 0)
  console.log(`\n${result.samples.length} samples (${result.samples.filter((s) => s.status === 'complete').length} complete). Charged this run: USD ${charged.toFixed(4)}; ledger total USD ${result.ledger.spentUsd.toFixed(4)} of ${result.ledger.capUsd}.`)
  if (result.stopped) console.log(`Stopped early: ${result.stopped}`)
  console.log(`Blind review: ${join(result.runDir, 'review', 'index.html')}`)
  console.log(`Ratings sheet: ${join(result.runDir, 'review', 'ratings.csv')}`)
  console.log(`Private report (names conditions and models; read after rating): ${join(result.runDir, 'report.md')}`)
}

async function dry(a: Record<string, string | true>) {
  const materials = a.materials ? await loadMaterials(String(a.materials)) : [await syntheticMaterial()]
  const outDir = typeof a.out === 'string' ? resolve(a.out) : join(tmpdir(), 'lyceo-bench-dry')
  mkdirSync(outDir, { recursive: true })
  const fake = fakeProviders()
  const keys = { anthropicKey: 'dry-run', openaiKey: 'dry-run' }
  const common = { mode: 'dry' as const, materials, outDir, cacheDir: join(outDir, 'cache'), capUsd: 15, keys, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto' }
  const ledgerFile = join(outDir, `ledger-${Date.now()}.jsonl`)
  const available = await checkModels([...CANDIDATES], keys, fake.fetch)
  console.log(`Model check (fake): ${available.map((m) => `${m.model} ${m.detail}`).join('; ')}`)
  const one = await runExperiment({ ...common, phase: 'conditions', conditions: CONDITION_IDS, models: ['claude-sonnet-4-6'], ledgerFile })
  finish(one)
  const two = await runExperiment({ ...common, phase: 'models', conditions: ['D'], models: [...CANDIDATES], ledgerFile, reuseDir: one.runDir })
  finish(two)
  console.log(`\nFake API calls: ${fake.calls.anthropic} Anthropic, ${fake.calls.openai} OpenAI, ${fake.calls.models} model checks. No real API was called.`)
}

async function score(a: Record<string, string | true>) {
  const dir = resolve(str(a.run, ''))
  if (!existsSync(join(dir, 'key', 'key.json'))) throw new Error('Give the run folder with --run')
  const ratings = readFileSync(str(a.ratings, join(dir, 'review', 'ratings.csv')), 'utf8')
  const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) as { samples: { key: string; checks: SampleChecks }[] }
  const checks = new Map(summary.samples.map((s) => [s.key, s.checks]))
  const by = str(a.by, 'condition') as 'condition' | 'model'
  const { table, problems } = scoreRatings(ratings, readKey(join(dir, 'key', 'key.json')), checks, by)
  const f = (x: number | null) => (x === null ? '–' : x.toFixed(2))
  const md = [
    `| ${by} | Samples | Headline (correct, understanding, transfer) | Correct | Understanding | Transfer | Derivations | Examples | Mistakes | Faithful | Economy | Words |`,
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...table.map((r) => `| ${r.group} | ${r.samples} | ${f(r.headline)} | ${f(r.mean.correct)} | ${f(r.mean.understanding)} | ${f(r.mean.transfer)} | ${f(r.mean.derivations)} | ${f(r.mean.examples)} | ${f(r.mean.misconceptions)} | ${f(r.mean.faithful)} | ${f(r.mean.economy)} | ${r.words} |`),
  ].join('\n')
  writeFileSync(join(dir, `scores-by-${by}.md`), `${md}\n${problems.length ? `\nProblems:\n${problems.map((p) => `- ${p}`).join('\n')}\n` : ''}`)
  console.log(md)
  if (problems.length) console.log(`\n${problems.join('\n')}`)
}

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  const a = args(rest)
  if (command === 'plan') return plan(a)
  if (command === 'dry') return dry(a)
  if (command === 'run') return run(a)
  if (command === 'score') return score(a)
  if (command === 'check-models') {
    const models = list(a.models).length ? list(a.models) : [...CANDIDATES]
    for (const m of models) priceOf(m)
    const res = await checkModels(models, { anthropicKey: process.env.ANTHROPIC_API_KEY, openaiKey: process.env.OPENAI_API_KEY })
    for (const r of res) console.log(`${r.model} (${MODELS[r.model].name}): ${r.detail}`)
    return
  }
  console.log('Commands: plan, dry, check-models, run, score. See bench/teach/README.md.')
}

main().catch((err) => {
  console.error(process.env.BENCH_DEBUG && err instanceof Error ? err.stack : err instanceof Error ? err.message : err)
  process.exit(1)
})
