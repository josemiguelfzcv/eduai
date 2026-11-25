import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sampleChecks, verdictSchema, verifierFor, verifierRequest, type SampleChecks, type Verdict } from './checks'
import { CONDITIONS, type ConditionId } from './conditions'
import { BudgetExceededError, Ledger, type LedgerLimits } from './ledger'
import type { Material } from './materials'
import { callModel, modelClients, StopRunError, type CallRecord, type ModelRequest } from './models'
import { readPages, runSample, sampleKey, type PageReading, type Sample } from './pipeline'
import { EXPECTED_SECTIONS, sampleCeiling, type Cell } from './plan'
import { priceOf } from './pricing'
import { writeReport } from './report'
import { writeBlindReview } from './review'

// One run of the experiment.
//
//   conditions  the model fixed, the condition varied (A to D)
//   models      the condition fixed (the best from "conditions"), the model varied; optionally each model also
//               with a baseline condition (today's Lyceo, A), to see whether the better teaching holds on every model
//   repeat      more samples of configurations already run, to measure how consistent they are; the earlier samples
//               of the same configurations are shown again beside the new ones, so all of them are rated together
//
// A run that changes both the condition and the model at once is refused: it couldn't say which change mattered.
// Samples are made in priority order: every configuration on the first material, then on the next, then the
// baseline (if any), then the next repetition. A sample is started only if its ceiling with a usual plan
// (everything at its limit, check included) fits in what remains, and continues past its plan only if the ceiling of
// the rest, for the plan it got, still fits. It is checked right after it is written, so a run that reaches its
// budget leaves only finished, checked samples behind.

export type Phase = 'conditions' | 'models' | 'repeat'

export type RunOptions = {
  mode: 'dry' | 'paid'
  phase: Phase
  /** conditions: the conditions with one model. models: one condition with the models. repeat: the pairs to repeat. */
  conditions: ConditionId[]
  models: string[]
  /** models: a second condition every model also runs, after the main one (today's Lyceo, A, as a reference). */
  baseline?: ConditionId
  pairs?: { condition: ConditionId; model: string }[]
  /** Samples of each configuration in this run; repeat runs number them after the ones already made. */
  replicates: number
  firstReplicate?: number
  /** The model that transcribes D's pages. Fixed across runs, so only the teaching model changes in phase "models". */
  transcribeModel: string
  /** "auto" checks each sample with a model from the other provider; "none" skips the mathematical check. */
  verifier: string
  materials: Material[]
  outDir: string
  ledgerFile: string
  limits: LedgerLimits
  cacheDir: string
  maxTranscribedPages: number
  keys: { anthropicKey?: string; openaiKey?: string }
  fetch?: typeof fetch
  log?: (line: string) => void
  /** Finished runs whose samples are reused (not generated or paid again) when they match a planned cell. */
  reuseDirs?: string[]
}

type CellOptions = Pick<RunOptions, 'phase' | 'conditions' | 'models' | 'baseline' | 'pairs' | 'replicates' | 'firstReplicate'>

/** The samples to make, in batches of priority: each batch is made on every material before the next begins. */
export function batchesOf(o: CellOptions): Cell[][] {
  const first = o.firstReplicate ?? 1
  const reps = Array.from({ length: o.replicates }, (_, i) => first + i)
  const tiers: { condition: ConditionId; model: string }[][] =
    o.phase === 'conditions'
      ? [o.conditions.map((condition) => ({ condition, model: o.models[0] }))]
      : o.phase === 'models'
        ? [
            o.models.map((model) => ({ condition: o.conditions[0], model })),
            ...(o.baseline ? [o.models.map((model) => ({ condition: o.baseline!, model }))] : []),
          ]
        : [o.pairs ?? []]
  return reps.flatMap((replicate) => tiers.map((tier) => tier.map((p) => ({ ...p, replicate })))).filter((b) => b.length)
}

export function cellsOf(o: CellOptions): Cell[] {
  return batchesOf(o).flat()
}

export function validatePhase(o: CellOptions & Pick<RunOptions, 'transcribeModel' | 'verifier'>) {
  if (!(Number.isInteger(o.replicates) && o.replicates >= 1 && o.replicates <= 5)) throw new Error('Replicates must be 1 to 5')
  for (const m of [...o.models, ...(o.pairs ?? []).map((p) => p.model), o.transcribeModel]) priceOf(m)
  for (const c of [...o.conditions, ...(o.pairs ?? []).map((p) => p.condition), ...(o.baseline ? [o.baseline] : [])])
    if (!CONDITIONS[c]) throw new Error(`Unknown condition ${c}`)
  if (o.baseline && o.phase !== 'models') throw new Error('A baseline condition belongs to phase "models"')
  if (o.baseline && o.baseline === o.conditions[0]) throw new Error('The baseline must differ from the condition being compared')
  if (new Set(cellsOf(o).map((c) => `${c.condition}/${c.model}/${c.replicate}`)).size !== cellsOf(o).length)
    throw new Error('The same configuration is listed twice')
  if (o.verifier !== 'auto' && o.verifier !== 'none') priceOf(o.verifier)
  if (o.phase === 'conditions') {
    if (!o.conditions.length) throw new Error('Choose the conditions to compare')
    if (o.models.length !== 1) throw new Error('Phase "conditions" keeps the model fixed: give exactly one model')
  } else if (o.phase === 'models') {
    if (o.conditions.length !== 1) throw new Error('Phase "models" keeps the teaching fixed: give exactly one condition (the best one from phase "conditions")')
    if (!o.models.length) throw new Error('Choose the models to compare')
  } else if (o.phase === 'repeat') {
    if (!o.pairs?.length) throw new Error('Phase "repeat" needs the configurations to repeat, like --pairs C:claude-opus-5-5,C:gpt-6.2-sol')
    if ((o.firstReplicate ?? 1) < 2) throw new Error('Repetitions start at replicate 2: replicate 1 is the comparison itself')
  } else throw new Error(`Unknown phase ${String(o.phase)}`)
}

/**
 * Whether an earlier sample can stand for its configuration in a later run: one that ran to its end, whether every
 * part came out whole or some part was cut off or malformed (what that configuration does). A sample with a part
 * that failed for lack of an answer (an outage after every retry) is made again.
 */
export function isReusable(s: Sample) {
  if (s.status === 'complete') return true
  if (s.status !== 'incomplete') return false
  return ![...s.sections, ...s.explanations].some((x) => x.status === 'failed')
}

export function readRun(dir: string) {
  const samples = JSON.parse(readFileSync(join(dir, 'samples.json'), 'utf8')) as Sample[]
  const verdicts: Record<string, { verdict: Verdict | null; model: string | null }> = existsSync(join(dir, 'verdicts.json'))
    ? JSON.parse(readFileSync(join(dir, 'verdicts.json'), 'utf8'))
    : {}
  return { samples, verdicts }
}

export async function runExperiment(o: RunOptions) {
  validatePhase(o)
  const log = o.log ?? (() => {})
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${o.mode}-${o.phase}`
  const runDir = join(o.outDir, runId)
  mkdirSync(runDir, { recursive: true })
  const ledger = new Ledger(o.ledgerFile, o.limits, runId, { lock: o.mode === 'paid' })
  const records: CallRecord[] = []
  const record = (r: CallRecord) => {
    records.push(r)
    appendFileSync(join(runDir, 'calls.jsonl'), `${JSON.stringify(r)}\n`)
  }
  const modelFor = modelClients({ ...o.keys, fetch: o.fetch })
  const call = (req: ModelRequest) =>
    callModel(req, { ledger, modelFor, record, sleep: o.mode === 'dry' ? async () => {} : undefined })
  const samples: Sample[] = []
  const skipped: string[] = []
  const readings = new Map<string, PageReading>()
  const checks = new Map<string, SampleChecks>()
  const verdicts = new Map<string, { verdict: Verdict | null; model: string | null }>()
  let stopped: string | null = null
  const cells = cellsOf(o)
  const phaseText =
    o.phase === 'conditions'
      ? `conditions ${o.conditions.join(', ')} with the model fixed (${o.models[0]})`
      : o.phase === 'models'
        ? `models ${o.models.join(', ')} with the condition fixed (${o.conditions[0]})${o.baseline ? `, each also with ${o.baseline} for reference` : ''}`
        : `repetitions of ${(o.pairs ?? []).map((p) => `${p.condition} with ${p.model}`).join('; ')}, shown beside their earlier samples`
  const sourceOf = (material: Material) => readings.get(material.manifest.id)?.pages ?? material.pages
  try {
    const earlier = (o.reuseDirs ?? []).map(readRun)
    const reusable = earlier.flatMap((r) => r.samples)
    const reusedVerdicts = Object.assign({}, ...earlier.map((r) => r.verdicts)) as Record<string, { verdict: Verdict | null; model: string | null }>
    const reuse = (before: Sample, material: Material) => {
      log(`${before.key}: reused`)
      samples.push(before)
      checks.set(before.key, sampleChecks(before, material, sourceOf(material)))
      verdicts.set(before.key, reusedVerdicts[before.key] ?? { verdict: null, model: null })
    }
    if (o.phase === 'repeat') {
      const first = o.firstReplicate ?? 2
      for (const p of o.pairs ?? [])
        if (!reusable.some((s) => s.condition === p.condition && s.model === p.model && s.replicate === 1))
          throw new Error(`Repeat ${p.condition} with ${p.model} only after its first sample exists: give that run with --reuse`)
      // The earlier samples of these configurations are rated again beside the new ones, in the same sitting.
      for (const material of o.materials)
        for (const p of o.pairs ?? [])
          for (const before of reusable)
            if (
              before.materialId === material.manifest.id &&
              before.condition === p.condition &&
              before.model === p.model &&
              before.replicate < first &&
              isReusable(before) &&
              !samples.some((x) => x.key === before.key)
            )
              reuse(before, material)
    }
    for (const batch of batchesOf(o))
      for (const material of o.materials)
        for (const cell of batch) {
          const id = material.manifest.id
          const key = sampleKey(id, cell.condition, cell.model, cell.replicate)
          const before = reusable.find((s) => s.key === key && isReusable(s))
          if (before) {
            reuse(before, material)
            continue
          }
          let reading: PageReading = { pages: material.pages, risks: [], transcribed: [], problems: [] }
          if (CONDITIONS[cell.condition].multimodal) {
            if (!readings.has(id)) {
              log(`${id}: reading pages from their images with ${o.transcribeModel}`)
              readings.set(id, await readPages(material, { multimodal: true, model: o.transcribeModel, call, cacheDir: o.cacheDir, maxPages: o.maxTranscribedPages }))
            }
            reading = readings.get(id)!
          }
          const checker = o.verifier === 'none' ? null : verifierFor(cell.model, o.verifier === 'auto' ? undefined : o.verifier)
          const bound = sampleCeiling({ material, pages: reading.pages, cell, verifier: checker })
          const ceiling = bound.totalUsd(EXPECTED_SECTIONS)
          if (!ledger.canAfford(ceiling)) {
            skipped.push(`${key} (its ceiling, USD ${ceiling.toFixed(2)}, didn't fit in the USD ${Math.max(0, ledger.availableUsd).toFixed(2)} left)`)
            log(`${key}: not started; it might not finish within the budget`)
            continue
          }
          log(`${key}: writing`)
          const sample = await runSample({
            material,
            condition: cell.condition,
            model: cell.model,
            replicate: cell.replicate,
            reading,
            call,
            canFinish: (plan) => ledger.canAfford(bound.afterPlanUsd(plan.outline.length)),
          })
          if (sample.abandoned) {
            skipped.push(`${key} (stopped after its plan: ${sample.abandoned}; only the plan was paid for)`)
            log(`${key}: stopped after its plan; the rest might not fit in the budget`)
            continue
          }
          samples.push(sample)
          // Every sample of a material is checked against the same, best available reading of the lecture.
          checks.set(key, sampleChecks(sample, material, sourceOf(material)))
          if (!checker || !sample.sections.length) {
            verdicts.set(key, { verdict: null, model: null })
            continue
          }
          const req = verifierRequest(sample, material, sourceOf(material))
          const res = await call({ callId: `verify/${key}`, step: 'verify', model: checker, ...req, schema: verdictSchema })
          verdicts.set(key, { verdict: res.status === 'ok' ? (res.object as Verdict) : null, model: checker })
        }
  } catch (err) {
    if (err instanceof StopRunError || err instanceof BudgetExceededError) {
      stopped = err.message
      log(stopped)
    } else {
      ledger.release()
      throw err
    }
  }
  ledger.release()
  for (const s of samples) {
    if (checks.has(s.key)) continue
    const material = o.materials.find((m) => m.manifest.id === s.materialId)!
    checks.set(s.key, sampleChecks(s, material, sourceOf(material)))
  }
  for (const s of samples) if (!verdicts.has(s.key)) verdicts.set(s.key, { verdict: null, model: null })
  writeFileSync(join(runDir, 'samples.json'), JSON.stringify(samples, null, 2))
  writeFileSync(join(runDir, 'verdicts.json'), JSON.stringify(Object.fromEntries(verdicts), null, 2))
  writeFileSync(
    join(runDir, 'readings.json'),
    JSON.stringify(Object.fromEntries([...readings].map(([k, r]) => [k, { risks: r.risks, transcribed: r.transcribed, problems: r.problems }])), null, 2),
  )
  writeBlindReview({ dir: join(runDir, 'review'), keyFile: join(runDir, 'key', 'key.json'), runId, materials: o.materials, samples, checks, verdicts })
  writeReport({
    dir: runDir,
    runId,
    mode: o.mode,
    phase: phaseText,
    ledger,
    records,
    samples,
    checks,
    verdicts,
    notes: [
      `Conditions: ${[...new Set(cells.map((c) => c.condition))].map((c) => `${c} (${CONDITIONS[c].name}): ${CONDITIONS[c].change}`).join(' ')}`,
      `Page transcription for D: ${o.transcribeModel}, at most ${o.maxTranscribedPages} pages per material.`,
      `Mathematical check: ${o.verifier === 'none' ? 'off' : o.verifier === 'auto' ? 'a model from the other provider (GPT-6.2 Sol checks Claude; Claude Opus 5.5 checks GPT)' : o.verifier}.`,
      `Limits: USD ${o.limits.capUsd.toFixed(2)} for the whole experiment (USD ${(o.limits.marginUsd ?? 0).toFixed(2)} kept in reserve)${Number.isFinite(o.limits.runCapUsd ?? Infinity) ? `, USD ${o.limits.runCapUsd!.toFixed(2)} for this run` : ''}.`,
      ...(o.reuseDirs?.length ? [`Reused from earlier runs: ${samples.filter((x) => x.key && !records.some((r) => r.callId.startsWith(`${x.key}/`))).map((x) => x.key).join(', ') || 'none matched'}.`] : []),
      ...(skipped.length ? [`Not started, so as not to leave a half-written sample: ${skipped.join('; ')}.`] : []),
      ...(stopped ? [`**The run stopped early:** ${stopped}`] : []),
    ],
  })
  return { runId, runDir, samples, records, ledger, stopped, skipped }
}
