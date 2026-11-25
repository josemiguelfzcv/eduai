import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PageText } from '../../app/lib/skill-map'
import { sampleChecks, verdictSchema, verifierFor, verifierRequest, type SampleChecks, type Verdict } from './checks'
import { CONDITIONS, type ConditionId } from './conditions'
import { assertLedgerCoversRuns, BudgetExceededError, Ledger, type LedgerLimits } from './ledger'
import type { Material } from './materials'
import { callModel, modelClients, StopRunError, type CallRecord, type ModelRequest } from './models'
import { changedInputs, checkFingerprint, sampleInputs, type SampleInputs } from './fingerprint'
import { cachedReading, readPages, runSample, sampleKey, type PageReading, type Sample } from './pipeline'
import { EXPECTED_SECTIONS, LIKELY_FACTOR, sampleCeiling, sampleExpected, type Cell } from './plan'
import { priceOf, type Provider } from './pricing'
import { privatePath } from './privacy'
import { sampleUsage, writeReport } from './report'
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
  /** models: a second condition every model also runs, after the main one (today's architecture, A, as a reference). */
  baseline?: ConditionId
  /**
   * conditions: Lyceo's production model, which also makes condition A, after the conditions on the fixed model: Lyceo
   * as it runs today, the baseline every change is measured against. A on the fixed model differs from it only in the
   * model.
   */
  production?: string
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
  /**
   * How a sample is admitted. "strict" (default): only if its ceiling (everything at its limit) fits, so no sample is
   * ever left half-written. "likely": if three times its expected cost fits, to use the last of a budget on
   * repetitions; a sample that costs far more than expected may then meet the budget partway and be lost.
   */
  admission?: 'strict' | 'likely'
}

type CellOptions = Pick<RunOptions, 'phase' | 'conditions' | 'models' | 'baseline' | 'production' | 'pairs' | 'replicates' | 'firstReplicate'>

/** The samples to make, in batches of priority: each batch is made on every material before the next begins. */
export function batchesOf(o: CellOptions): Cell[][] {
  const first = o.firstReplicate ?? 1
  const reps = Array.from({ length: o.replicates }, (_, i) => first + i)
  const tiers: { condition: ConditionId; model: string }[][] =
    o.phase === 'conditions'
      ? [o.conditions.map((condition) => ({ condition, model: o.models[0] })), ...(o.production ? [[{ condition: 'A' as ConditionId, model: o.production }]] : [])]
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
  if (o.production && o.phase !== 'conditions') throw new Error('The production baseline belongs to phase "conditions"')
  if (o.production && o.production === o.models[0])
    throw new Error('The production model is already the fixed model: condition A on it is in the run')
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

/** A sample's mathematical check, with the fingerprint of the check that produced it. */
export type VerdictRecord = {
  verdict: Verdict | null
  model: string | null
  check?: string | null
}

export function readRun(dir: string) {
  const samples = JSON.parse(readFileSync(join(dir, 'samples.json'), 'utf8')) as Sample[]
  const verdicts: Record<string, VerdictRecord> = existsSync(join(dir, 'verdicts.json')) ? JSON.parse(readFileSync(join(dir, 'verdicts.json'), 'utf8')) : {}
  const summary = existsSync(join(dir, 'summary.json'))
    ? (JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) as {
        mode?: string
      })
    : {}
  return {
    samples,
    verdicts,
    mode: summary.mode === 'paid' || summary.mode === 'dry' ? summary.mode : 'unknown',
  }
}

const textReading = (material: Material): PageReading => ({
  pages: material.pages,
  risks: [],
  transcribed: [],
  problems: [],
})

type ReuseContext = {
  materials: Material[]
  transcribeModel: string
  maxTranscribedPages: number
  verifier: string
}

/** The checker of a configuration's samples ("auto": a model from the other provider). */
export const checkerFor = (verifier: string, model: string) => (verifier === 'none' ? null : verifierFor(model, verifier === 'auto' ? undefined : verifier))

/**
 * Whether an earlier sample can stand in for `cell` on `material`: the same key, finished, and made from exactly the
 * inputs this run would use (fingerprint.ts). `pages` are the pages the cell would be taught from.
 */
export function matchEarlier(
  o: ReuseContext & {
    earlier: Sample[]
    material: Material
    cell: Cell
    pages: PageText[]
  },
) {
  const key = sampleKey(o.material.manifest.id, o.cell.condition, o.cell.model, o.cell.replicate)
  const before = o.earlier.find((s) => s.key === key && isReusable(s))
  if (!before) return { key, sample: null, changed: [] as string[] }
  const now = sampleInputs({
    material: o.material,
    condition: o.cell.condition,
    model: o.cell.model,
    pages: o.pages,
    transcribeModel: o.transcribeModel,
    maxTranscribedPages: o.maxTranscribedPages,
  })
  const changed = changedInputs(before.inputs, now)
  return { key, sample: changed.length ? null : before, changed }
}

/**
 * What a run with these cells could reuse from earlier runs, without calling anything: for each sample key, "reuse"
 * (sample and check), "recheck" (the sample, checked again) or nothing; and the samples refused because their inputs
 * changed. D's pages come from cached transcriptions; without them its samples can't be compared and are refused.
 */
export async function previewReuse(o: ReuseContext & { reuseDirs: string[]; cells: Cell[]; cacheDir: string }) {
  const earlier = o.reuseDirs.map(readRun)
  const samples = earlier.flatMap((r) => r.samples)
  const verdicts = Object.assign({}, ...earlier.map((r) => r.verdicts)) as Record<string, VerdictRecord>
  const decisions = new Map<string, 'reuse' | 'recheck'>()
  const refused: string[] = []
  for (const material of o.materials) {
    const cached = await cachedReading(material, {
      model: o.transcribeModel,
      cacheDir: o.cacheDir,
      maxPages: o.maxTranscribedPages,
    })
    const source = cached?.pages ?? material.pages
    for (const cell of o.cells) {
      const multimodal = CONDITIONS[cell.condition].multimodal
      if (multimodal && !cached) {
        const key = sampleKey(material.manifest.id, cell.condition, cell.model, cell.replicate)
        if (samples.some((s) => s.key === key)) refused.push(`${key} (its page transcriptions aren't cached here, so its pages can't be compared)`)
        continue
      }
      const m = matchEarlier({
        ...o,
        earlier: samples,
        material,
        cell,
        pages: multimodal ? cached!.pages : material.pages,
      })
      if (m.changed.length) refused.push(`${m.key} (${m.changed.join(', ')} changed)`)
      if (!m.sample) continue
      const checker = checkerFor(o.verifier, cell.model)
      decisions.set(m.key, !checker || verdicts[m.key]?.check === checkFingerprint(checker, source) ? 'reuse' : 'recheck')
    }
  }
  return { decisions, refused }
}

export async function runExperiment(o: RunOptions) {
  validatePhase(o)
  // Outputs hold lecture text, model answers and the simulated student: only private folders (privacy.ts). A dry
  // run on synthetic material may use the system's temporary directory.
  const allowTemp = o.mode === 'dry' && o.materials.every((m) => m.manifest.source === 'synthetic')
  privatePath(o.outDir, { what: 'The run’s output folder', allowTemp })
  privatePath(o.cacheDir, { what: 'The transcription cache', allowTemp })
  privatePath(o.ledgerFile, { what: 'The spending ledger', allowTemp })
  for (const dir of o.reuseDirs ?? []) {
    const mode = readRun(dir).mode
    if (o.mode === 'paid' && mode !== 'paid') throw new Error(`${dir} is a ${mode} run: a paid run reuses only paid samples.`)
  }
  const log = o.log ?? (() => {})
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${o.mode}-${o.phase}`
  const runDir = join(o.outDir, runId)
  mkdirSync(runDir, { recursive: true })
  const ledger = new Ledger(o.ledgerFile, o.limits, runId, {
    lock: o.mode === 'paid',
  })
  // A paid run needs the whole ledger: one that lost what earlier paid runs spent (deleted, an older copy, cut short) stops it.
  if (o.mode === 'paid')
    try {
      assertLedgerCoversRuns(ledger, o.outDir)
    } catch (err) {
      ledger.release()
      throw err
    }
  const records: CallRecord[] = []
  const record = (r: CallRecord) => {
    records.push(r)
    appendFileSync(join(runDir, 'calls.jsonl'), `${JSON.stringify(r)}\n`)
  }
  const modelFor = modelClients({ ...o.keys, fetch: o.fetch })
  const call = (req: ModelRequest) =>
    callModel(req, {
      ledger,
      modelFor,
      record,
      sleep: o.mode === 'dry' ? async () => {} : undefined,
    })
  const samples: Sample[] = []
  const skipped: string[] = []
  const notReused: string[] = []
  const readings = new Map<string, PageReading>()
  const checks = new Map<string, SampleChecks>()
  const verdicts = new Map<string, VerdictRecord>()
  let stopped: string | null = null
  const cells = cellsOf(o)
  const phaseText =
    o.phase === 'conditions'
      ? `conditions ${o.conditions.join(', ')} with the model fixed (${o.models[0]})${o.production ? `, and Lyceo in production today (A with ${o.production}) as the baseline` : ''}`
      : o.phase === 'models'
        ? `models ${o.models.join(', ')} with the condition fixed (${o.conditions[0]})${o.baseline ? `, each also with ${o.baseline} for reference` : ''}`
        : `repetitions of ${(o.pairs ?? []).map((p) => `${p.condition} with ${p.model}`).join('; ')}, shown beside their earlier samples`
  // Every sample of a material is checked against the same, best reading of the lecture: D's, when this run makes
  // it or an earlier one cached all of it, otherwise the text layer.
  const sourceOf = (material: Material) => readings.get(material.manifest.id)?.pages ?? material.pages
  const readingFor = (material: Material, condition: ConditionId) =>
    CONDITIONS[condition].multimodal ? readings.get(material.manifest.id)! : textReading(material)
  const inputsFor = (material: Material, cell: Cell): SampleInputs =>
    sampleInputs({
      material,
      condition: cell.condition,
      model: cell.model,
      pages: readingFor(material, cell.condition).pages,
      transcribeModel: o.transcribeModel,
      maxTranscribedPages: o.maxTranscribedPages,
    })
  try {
    const earlier = (o.reuseDirs ?? []).map(readRun)
    const reusable = earlier.flatMap((r) => r.samples)
    const reusedVerdicts = Object.assign({}, ...earlier.map((r) => r.verdicts)) as Record<string, VerdictRecord>
    const multimodalRun = cells.some((c) => CONDITIONS[c.condition].multimodal)
    for (const material of o.materials) {
      const id = material.manifest.id
      if (multimodalRun) {
        log(`${id}: reading pages from their images with ${o.transcribeModel}`)
        readings.set(
          id,
          await readPages(material, {
            multimodal: true,
            model: o.transcribeModel,
            call,
            cacheDir: o.cacheDir,
            maxPages: o.maxTranscribedPages,
          }),
        )
      } else {
        const cached = await cachedReading(material, {
          model: o.transcribeModel,
          cacheDir: o.cacheDir,
          maxPages: o.maxTranscribedPages,
        })
        if (cached) readings.set(id, cached)
      }
    }
    /** Checks a sample, or reuses its earlier check when that check read the same lecture text with the same checker. */
    const check = async (sample: Sample, material: Material, checker: string | null) => {
      const fingerprint = checkFingerprint(checker, sourceOf(material))
      const prior = reusedVerdicts[sample.key]
      if (prior && prior.check === fingerprint && prior.model === checker) {
        verdicts.set(sample.key, prior)
        return
      }
      if (!checker || !sample.sections.length) {
        verdicts.set(sample.key, { verdict: null, model: null, check: null })
        return
      }
      const req = verifierRequest(sample, material, sourceOf(material))
      const res = await call({
        callId: `verify/${sample.key}`,
        step: 'verify',
        model: checker,
        ...req,
        schema: verdictSchema,
      })
      verdicts.set(sample.key, {
        verdict: res.status === 'ok' ? (res.object as Verdict) : null,
        model: checker,
        check: fingerprint,
      })
    }
    const reuse = async (before: Sample, material: Material) => {
      log(`${before.key}: reused`)
      samples.push(before)
      checks.set(before.key, sampleChecks(before, material, sourceOf(material)))
      await check(before, material, checkerFor(o.verifier, before.model))
    }
    if (o.phase === 'repeat') {
      const first = o.firstReplicate ?? 2
      // Only samples made from exactly this run's inputs are comparable with the new ones.
      const matching = (material: Material, s: Sample) =>
        changedInputs(
          s.inputs,
          inputsFor(material, {
            condition: s.condition,
            model: s.model,
            replicate: s.replicate,
          }),
        )
      for (const p of o.pairs ?? []) {
        const firsts = reusable.filter((s) => s.condition === p.condition && s.model === p.model && s.replicate === 1)
        if (!firsts.length) throw new Error(`Repeat ${p.condition} with ${p.model} only after its first sample exists: give that run with --reuse`)
        for (const s of firsts) {
          const material = o.materials.find((m) => m.manifest.id === s.materialId)
          const changed = material ? matching(material, s) : ['the material is not in this run']
          if (changed.length)
            throw new Error(
              `The first sample of ${p.condition} with ${p.model} (${s.key}) was made from different inputs (${changed.join(', ')} changed), so new repetitions wouldn't be comparable with it.`,
            )
        }
      }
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
            ) {
              const changed = matching(material, before)
              if (changed.length) notReused.push(`${before.key} (${changed.join(', ')} changed)`)
              else await reuse(before, material)
            }
    }
    // What a sample needs left in the budget to be started, under this run's admission rule.
    const startUsd = (material: Material, cell: Cell) => {
      const pages = readingFor(material, cell.condition).pages
      const checker = checkerFor(o.verifier, cell.model)
      return o.admission === 'likely'
        ? LIKELY_FACTOR * sampleExpected({ material, pages, sourcePages: sourceOf(material), cell, verifier: checker }).totalUsd
        : sampleCeiling({ material, pages, cell, verifier: checker }).totalUsd(EXPECTED_SECTIONS)
    }
    for (const batch of batchesOf(o)) {
      // The comparison phases go material by material, so a short budget still leaves whole comparisons on the first.
      // Repetitions only add samples, so they start with the ones that need the most room: more of them then fit.
      const order = o.materials.flatMap((material) => batch.map((cell) => ({ material, cell })))
      if (o.phase === 'repeat') order.sort((x, y) => startUsd(y.material, y.cell) - startUsd(x.material, x.cell))
      for (const { material, cell } of order) {
        const reading = readingFor(material, cell.condition)
        const match = matchEarlier({
          ...o,
          earlier: reusable,
          material,
          cell,
          pages: reading.pages,
        })
        const key = match.key
        if (match.sample) {
          await reuse(match.sample, material)
          continue
        }
        if (match.changed.length) {
          notReused.push(`${key} (${match.changed.join(', ')} changed)`)
          log(`${key}: not reused, its inputs changed (${match.changed.join(', ')}); writing it again`)
        }
        const checker = checkerFor(o.verifier, cell.model)
        const likely = o.admission === 'likely'
        const bound = sampleCeiling({
          material,
          pages: reading.pages,
          cell,
          verifier: checker,
        })
        const expected = sampleExpected({
          material,
          pages: reading.pages,
          sourcePages: sourceOf(material),
          cell,
          verifier: checker,
        })
        // What the sample needs, by provider: its own calls on its model's provider, its check on the checker's. It
        // must fit in the total and under each provider's limit.
        const need = (teaching: number, check: number) => {
          const parts: Partial<Record<Provider, number>> = {}
          for (const [model, usd] of [
            [cell.model, teaching],
            [checker, check],
          ] as const)
            if (model && usd > 0) parts[priceOf(model).provider] = (parts[priceOf(model).provider] ?? 0) + usd
          return parts
        }
        const short = ledger.shortfall(
          likely
            ? need(LIKELY_FACTOR * expected.teachingUsd, LIKELY_FACTOR * expected.checkUsd)
            : need(bound.teachingUsd(EXPECTED_SECTIONS), bound.verifyUsd(EXPECTED_SECTIONS)),
        )
        if (short) {
          skipped.push(`${key} (its ${likely ? `likely cost, ${LIKELY_FACTOR} × expected` : 'ceiling'}: ${short})`)
          log(`${key}: not started; it might not finish within the budget`)
          continue
        }
        log(`${key}: writing`)
        const spentBefore = ledger.runSpentUsd
        let sample: Sample
        try {
          sample = await runSample({
            material,
            condition: cell.condition,
            model: cell.model,
            replicate: cell.replicate,
            reading,
            inputs: inputsFor(material, cell),
            call,
            canFinish: (plan) =>
              ledger.canAffordSplit(
                likely
                  ? need(LIKELY_FACTOR * expected.afterPlanTeachingUsd(plan.outline.length), LIKELY_FACTOR * expected.afterPlanCheckUsd(plan.outline.length))
                  : need(bound.afterPlanTeachingUsd(plan.outline.length), bound.verifyUsd(plan.outline.length)),
              ),
          })
        } catch (err) {
          // Only "likely" admission can meet the budget partway through a sample: say what that sample cost.
          if (err instanceof BudgetExceededError)
            skipped.push(`${key} (met the budget partway; USD ${(ledger.runSpentUsd - spentBefore).toFixed(2)} spent on it is lost)`)
          throw err
        }
        if (sample.abandoned) {
          skipped.push(`${key} (stopped after its plan: ${sample.abandoned}; only the plan was paid for)`)
          log(`${key}: stopped after its plan; the rest might not fit in the budget`)
          continue
        }
        sample.usage = sampleUsage(records.filter((r) => r.callId.startsWith(`${sample.key}/`)))
        samples.push(sample)
        checks.set(key, sampleChecks(sample, material, sourceOf(material)))
        await check(sample, material, checker)
      }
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
  for (const s of samples) if (!verdicts.has(s.key)) verdicts.set(s.key, { verdict: null, model: null, check: null })
  writeFileSync(join(runDir, 'samples.json'), JSON.stringify(samples, null, 2))
  writeFileSync(join(runDir, 'verdicts.json'), JSON.stringify(Object.fromEntries(verdicts), null, 2))
  writeFileSync(
    join(runDir, 'readings.json'),
    JSON.stringify(Object.fromEntries([...readings].map(([k, r]) => [k, { risks: r.risks, transcribed: r.transcribed, problems: r.problems }])), null, 2),
  )
  writeBlindReview({
    dir: join(runDir, 'review'),
    keyFile: join(runDir, 'key', 'key.json'),
    runId,
    materials: o.materials,
    samples,
    checks,
    verdicts,
  })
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
      `Mathematical check: ${o.verifier === 'none' ? 'off' : o.verifier === 'auto' ? 'a model from the other provider at the same list price (GPT-6.2 Sol checks Claude; Claude Sonnet 5.5 checks GPT)' : o.verifier}.`,
      `Admission: ${o.admission === 'likely' ? `likely (a sample started if ${LIKELY_FACTOR} × its expected cost fit; one that cost far more could meet the budget partway)` : 'strict (a sample started only if its ceiling fit)'}.`,
      `Limits: USD ${o.limits.capUsd.toFixed(2)} for the whole experiment (USD ${(o.limits.marginUsd ?? 0).toFixed(2)} kept in reserve)${Number.isFinite(o.limits.runCapUsd ?? Infinity) ? `, USD ${o.limits.runCapUsd!.toFixed(2)} for this run` : ''}.`,
      ...(o.reuseDirs?.length
        ? [
            `Reused from earlier runs: ${
              samples
                .filter((x) => x.key && !records.some((r) => r.callId.startsWith(`${x.key}/`)))
                .map((x) => x.key)
                .join(', ') || 'none matched'
            }.`,
          ]
        : []),
      `Check source: ${o.materials.map((m) => `${m.manifest.id}: ${readings.has(m.manifest.id) ? 'the multimodal reading (text layer plus page transcriptions)' : 'the text layer'}`).join('; ')}.`,
      `Lecture sizes: ${o.materials
        .map((m) => {
          const chars = (pages: PageText[]) => pages.reduce((n, p) => n + p.text.length + 16, 0)
          const text = chars(m.pages)
          const read = chars(sourceOf(m))
          // The lesson plan reads up to 80,000 characters and the check up to 60,000; past that, later pages are left out.
          const warn = read > 60_000 ? ' (longer than the 60,000 characters the check reads: its last pages are left out of the check)' : ''
          return `${m.manifest.id}, ${m.pages.length} pages, ${text.toLocaleString('en-US')} characters of text layer${read !== text ? `, ${read.toLocaleString('en-US')} with transcriptions` : ''}${warn}`
        })
        .join('; ')}.`,
      ...(notReused.length ? [`Not reused because their inputs changed since they were made (written again or left out): ${notReused.join('; ')}.`] : []),
      ...(skipped.length ? [`Not started, so as not to leave a half-written sample: ${skipped.join('; ')}.`] : []),
      ...(stopped ? [`**The run stopped early:** ${stopped}`] : []),
    ],
  })
  return {
    runId,
    runDir,
    samples,
    records,
    ledger,
    stopped,
    skipped,
    notReused,
  }
}
