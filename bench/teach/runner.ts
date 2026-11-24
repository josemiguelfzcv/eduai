import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sampleChecks, verdictSchema, verifierFor, verifierRequest, type SampleChecks, type Verdict } from './checks'
import { CONDITIONS, type ConditionId } from './conditions'
import { BudgetExceededError, Ledger } from './ledger'
import type { Material } from './materials'
import { callModel, modelClients, StopRunError, type CallRecord, type ModelRequest } from './models'
import { readPages, runSample, type PageReading, type Sample } from './pipeline'
import { priceOf } from './pricing'
import { writeReport } from './report'
import { writeBlindReview } from './review'

// One run of the experiment. Phase "conditions" holds the model fixed and varies the condition (A to D); phase
// "models" holds the condition fixed (the best one from phase "conditions") and varies the model. The two can't be
// mixed: a run that changed both at once couldn't say which change made the difference.

export type Phase = 'conditions' | 'models'

export type RunOptions = {
  mode: 'dry' | 'paid'
  phase: Phase
  conditions: ConditionId[]
  models: string[]
  /** The model that transcribes D's pages. Fixed across runs, so only the teaching model changes in phase "models". */
  transcribeModel: string
  /** "auto" checks each sample with a model from the other provider; "none" skips the mathematical check. */
  verifier: string
  materials: Material[]
  outDir: string
  ledgerFile: string
  cacheDir: string
  capUsd: number
  maxTranscribedPages: number
  keys: { anthropicKey?: string; openaiKey?: string }
  fetch?: typeof fetch
  log?: (line: string) => void
  /**
   * A finished run whose samples are reused instead of generated again (and paid again) when they match a planned
   * material, condition and model: phase "models" can reuse phase "conditions"' sample of the fixed model.
   */
  reuseDir?: string
}

export function validatePhase(o: Pick<RunOptions, 'phase' | 'conditions' | 'models' | 'transcribeModel' | 'verifier'>) {
  if (!o.conditions.length || !o.models.length) throw new Error('Choose at least one condition and one model')
  for (const c of o.conditions) if (!CONDITIONS[c]) throw new Error(`Unknown condition ${c}`)
  for (const m of [...o.models, o.transcribeModel]) priceOf(m)
  if (o.verifier !== 'auto' && o.verifier !== 'none') priceOf(o.verifier)
  if (o.phase === 'conditions' && o.models.length !== 1)
    throw new Error('Phase "conditions" keeps the model fixed: give exactly one model')
  if (o.phase === 'models' && o.conditions.length !== 1)
    throw new Error('Phase "models" keeps the teaching fixed: give exactly one condition (the best one from phase "conditions")')
}

export async function runExperiment(o: RunOptions) {
  validatePhase(o)
  const log = o.log ?? (() => {})
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${o.mode}-${o.phase}`
  const runDir = join(o.outDir, runId)
  mkdirSync(runDir, { recursive: true })
  const ledger = new Ledger(o.ledgerFile, o.capUsd, runId)
  const records: CallRecord[] = []
  const record = (r: CallRecord) => {
    records.push(r)
    appendFileSync(join(runDir, 'calls.jsonl'), `${JSON.stringify(r)}\n`)
  }
  const modelFor = modelClients({ ...o.keys, fetch: o.fetch })
  const call = (req: ModelRequest) =>
    callModel(req, { ledger, modelFor, record, sleep: o.mode === 'dry' ? async () => {} : undefined })
  const samples: Sample[] = []
  const readings = new Map<string, PageReading>()
  const checks = new Map<string, SampleChecks>()
  const verdicts = new Map<string, { verdict: Verdict | null; model: string | null }>()
  let stopped: string | null = null
  const reusable = o.reuseDir ? (JSON.parse(readFileSync(join(o.reuseDir, 'samples.json'), 'utf8')) as Sample[]) : []
  const reusedVerdicts: Record<string, { verdict: Verdict | null; model: string | null }> =
    o.reuseDir && existsSync(join(o.reuseDir, 'verdicts.json')) ? JSON.parse(readFileSync(join(o.reuseDir, 'verdicts.json'), 'utf8')) : {}
  const phaseText =
    o.phase === 'conditions'
      ? `conditions ${o.conditions.join(', ')} with the model fixed (${o.models[0]})`
      : `models ${o.models.join(', ')} with the condition fixed (${o.conditions[0]})`
  try {
    for (const material of o.materials) {
      const id = material.manifest.id
      const plain: PageReading = { pages: material.pages, risks: [], transcribed: [], problems: [] }
      for (const condition of o.conditions) {
        let reading = plain
        if (CONDITIONS[condition].multimodal) {
          if (!readings.has(id)) {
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
          }
          reading = readings.get(id)!
        }
        for (const model of o.models) {
          const earlier = reusable.find((s) => s.materialId === id && s.condition === condition && s.model === model && s.status === 'complete')
          if (earlier) {
            log(`${id}: condition ${condition}, ${model}: reused from ${o.reuseDir}`)
            samples.push(earlier)
            if (reusedVerdicts[earlier.key]) verdicts.set(earlier.key, reusedVerdicts[earlier.key])
            continue
          }
          log(`${id}: condition ${condition}, ${model}`)
          samples.push(await runSample({ material, condition, model, reading, call }))
        }
      }
    }
    for (const sample of samples) {
      const material = o.materials.find((m) => m.manifest.id === sample.materialId)!
      // Every sample of a material is checked against the same, best available reading of the lecture.
      const source = readings.get(sample.materialId)?.pages ?? material.pages
      checks.set(sample.key, sampleChecks(sample, material, source))
      if (verdicts.has(sample.key)) continue
      if (o.verifier === 'none' || !sample.sections.length) {
        verdicts.set(sample.key, { verdict: null, model: null })
        continue
      }
      const model = verifierFor(sample.model, o.verifier === 'auto' ? undefined : o.verifier)
      const req = verifierRequest(sample, material, source)
      const res = await call({ callId: `verify/${sample.key}`, step: 'verify', model, ...req, schema: verdictSchema })
      verdicts.set(sample.key, { verdict: res.status === 'ok' ? (res.object as Verdict) : null, model })
    }
  } catch (err) {
    if (err instanceof StopRunError || err instanceof BudgetExceededError) {
      stopped = err.message
      log(stopped)
    } else throw err
  } finally {
    for (const s of samples) {
      if (checks.has(s.key)) continue
      const material = o.materials.find((m) => m.manifest.id === s.materialId)!
      checks.set(s.key, sampleChecks(s, material, readings.get(s.materialId)?.pages ?? material.pages))
      verdicts.set(s.key, { verdict: null, model: null })
    }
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
        `Conditions: ${o.conditions.map((c) => `${c} (${CONDITIONS[c].name}): ${CONDITIONS[c].change}`).join(' ')}`,
        `Page transcription for D: ${o.transcribeModel}, at most ${o.maxTranscribedPages} pages per material.`,
        `Mathematical check: ${o.verifier === 'none' ? 'off' : o.verifier === 'auto' ? 'a model from the other provider (GPT-6.2 Sol checks Claude; Claude Opus 5.5 checks GPT)' : o.verifier}.`,
        ...(o.reuseDir ? [`Samples reused, not generated again, from ${o.reuseDir}: ${samples.filter((x) => reusable.includes(x)).map((x) => x.key).join(', ') || 'none matched'}.`] : []),
        ...(stopped ? [`**The run stopped early:** ${stopped}`] : []),
      ],
    })
  }
  return { runId, runDir, samples, records, ledger, stopped }
}
