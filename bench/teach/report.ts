import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SampleChecks, Verdict } from './checks'
import type { Ledger } from './ledger'
import type { CallRecord } from './models'
import type { Sample, SampleUsage } from './pipeline'
import { MODELS, PRICING, type Provider } from './pricing'

// The run's private report: tokens and cost per call, per sample and per step, the automatic checks, and every call
// that didn't finish. It names conditions and models, so read it after rating the blind samples.

const usd = (n: number) => `USD ${n.toFixed(4)}`
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
/** A call's counted cost: its real cost, or its worst case when the real cost couldn't be measured. */
const chargedOf = (r: CallRecord) => (r.costUsd === null ? r.worstUsd : r.costUsd)
export const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const secs = (x: number | null) => (x === null ? '–' : `${x.toFixed(1)} s`)

/** Cost and time of a sample's own calls (its check apart), from the records of the run that made it. */
export function sampleUsage(records: CallRecord[]): SampleUsage {
  const finalAttempt = new Map<string, CallRecord>()
  for (const r of records) if ((finalAttempt.get(r.callId)?.attempt ?? 0) < r.attempt) finalAttempt.set(r.callId, r)
  const last = [...finalAttempt.values()]
  const seconds = (step: string) => last.filter((r) => r.step === step).map((r) => r.latencyMs / 1000)
  const explanations = records.filter((r) => r.step === 'explanation')
  return {
    usd: sum(records.map(chargedOf)),
    explanationsUsd: sum(explanations.map(chargedOf)),
    explanations: new Set(explanations.map((r) => r.callId)).size,
    outlineSeconds: seconds('outline')[0] ?? null,
    sectionSeconds: seconds('section'),
    explanationSeconds: seconds('explanation'),
    retries: records.length - finalAttempt.size,
  }
}

export function writeReport(opts: {
  dir: string
  runId: string
  mode: 'dry' | 'paid'
  phase: string
  ledger: Ledger
  records: CallRecord[]
  samples: Sample[]
  checks: Map<string, SampleChecks>
  verdicts: Map<string, { verdict: Verdict | null; model: string | null }>
  notes: string[]
}) {
  const bySample = (s: Sample) => opts.records.filter((r) => r.callId.startsWith(`${s.key}/`))
  const tokens = (rs: CallRecord[]) => ({
    input: sum(rs.map((r) => r.tokens?.input ?? 0)),
    cacheRead: sum(rs.map((r) => r.tokens?.cacheRead ?? 0)),
    cacheWrite: sum(rs.map((r) => r.tokens?.cacheWrite ?? 0)),
    output: sum(rs.map((r) => r.tokens?.output ?? 0)),
    reasoning: sum(rs.map((r) => r.tokens?.reasoning ?? 0)),
  })
  const charged = (rs: CallRecord[]) => sum(rs.map(chargedOf))
  const sampleRows = opts.samples.map((s) => {
    const rs = bySample(s)
    const t = tokens(rs)
    const verify = opts.records.filter((r) => r.callId === `verify/${s.key}`)
    return `| ${s.materialId} | ${s.condition} | ${s.model} | ${s.replicate} | ${rs.length} | ${t.input} | ${t.cacheRead} | ${t.cacheWrite} | ${t.output} | ${t.reasoning} | ${usd(charged(rs))} | ${usd(charged(verify))} | ${rs.filter((r) => r.status === 'truncated').length} | ${rs.length ? s.status : `${s.status} (reused)`} |`
  })
  const usageRows = opts.samples.map((s) => {
    const u = s.usage
    return u
      ? `| ${s.materialId} | ${s.condition} | ${s.model} | ${s.replicate} | ${usd(u.usd)} | ${u.explanations ? usd(u.explanationsUsd / u.explanations) : '–'} | ${secs(u.outlineSeconds)} | ${secs(median(u.sectionSeconds))} | ${secs(sum(u.sectionSeconds))} | ${secs(median(u.explanationSeconds))} | ${u.retries} |`
      : `| ${s.materialId} | ${s.condition} | ${s.model} | ${s.replicate} | – | – | – | – | – | – | – |`
  })
  const steps = [...new Set(opts.records.map((r) => r.step))]
  const stepRows = steps.map((step) => {
    const rs = opts.records.filter((r) => r.step === step)
    return `| ${step} | ${new Set(rs.map((r) => r.callId)).size} | ${rs.length} | ${tokens(rs).output} | ${usd(charged(rs))} |`
  })
  const checkRows = opts.samples.map((s) => {
    const c = opts.checks.get(s.key)!
    const v = opts.verdicts.get(s.key)?.verdict
    const major = v ? v.errors.filter((e) => e.severity === 'major').length : '–'
    const minor = v ? v.errors.filter((e) => e.severity === 'minor').length : '–'
    return `| ${s.materialId} | ${s.condition} | ${s.model} | ${s.replicate} | ${c.words.lesson} / ${c.words.explanations} | ${c.formulas.errors.length} of ${c.formulas.total} | ${c.citations.missingPages.join(', ') || '–'} | ${c.quotes.notOnPage.length} of ${c.quotes.total} | ${c.facts.filter((f) => f.found).length} of ${c.facts.length} | ${major} / ${minor} |`
  })
  const providerText = (Object.entries(opts.ledger.providerCapsUsd) as [Provider, number][])
    .map(([p, cap]) => `; ${p === 'anthropic' ? 'Anthropic' : 'OpenAI'} ${usd(opts.ledger.providerSpentUsd(p))} of the USD ${cap.toFixed(2)} its limit allows`)
    .join('')
  const unfinished = opts.records.filter((r) => r.status !== 'ok')
  const overLimit = opts.records.filter((r) => r.overLimit)
  const runCharged = opts.ledger.runSpentUsd
  const models = [...new Set(opts.records.map((r) => r.model))]
  const md = `# Teaching benchmark ${opts.runId}

${opts.mode === 'dry' ? '**Dry run.** Every model answer came from a fake provider; tokens and costs are simulated and say nothing about real costs.\n\n' : ''}- Phase: ${opts.phase}
- Models called: ${models.map((m) => `${m} (${MODELS[m]?.name ?? '?'})`).join(', ')}
- Prices verified ${PRICING.verifiedOn}: ${PRICING.sources.anthropic}, ${PRICING.sources.openai}
- Counted against the budget in this run: ${usd(runCharged)}. In this ledger, all runs: ${usd(opts.ledger.spentUsd)} of the USD ${opts.ledger.capUsd.toFixed(2)} ceiling (USD ${opts.ledger.marginUsd.toFixed(2)} of it kept in reserve)${providerText}. These are the harness's own figures, computed from the usage each provider reported at the prices verified ${PRICING.verifiedOn}; each provider's bill is the final word (see "What this count is" below).
${opts.notes.map((n) => `- ${n}`).join('\n')}

## Cost by sample

| Material | Condition | Model | Replicate | Attempts | Input | Cache read | Cache write | Output | of which reasoning | Teaching (counted) | Its check (counted) | Cut off | Sample |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${sampleRows.join('\n')}

Teaching is the sample's own calls; its check is the mathematical check of it. Page transcriptions (condition D) are counted by step below. A reused sample was paid for in the run it came from.

## Cost and time per sample

What each sample's own calls cost and how long they took in the run that made it (a reused sample keeps its numbers), for weighing quality against price and speed. Times are whole answers, not the time to a first word, measured from this machine; a single run's times vary with the provider's load.

| Material | Condition | Model | Replicate | Teaching cost | Per explanation | Plan | Section (median) | All sections | Explanation (median) | Retries |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${usageRows.join('\n')}

## Cost by step

| Step | Calls | Attempts | Output tokens | Counted |
| --- | --- | --- | --- | --- |
${stepRows.join('\n')}

## Checks by sample

| Material | Condition | Model | Replicate | Words (lesson / explanations) | Formulas that don't render | Missing cited pages | Quotes not on their page | Required facts found | Checker errors (major / minor) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${checkRows.join('\n')}

## Calls that didn't finish normally

${unfinished.length ? unfinished.map((r) => `- ${r.callId} (attempt ${r.attempt}): ${r.status}${r.finishReason ? `, finish reason ${r.finishReason}` : ''}${r.error ? `, ${r.error}` : ''}`).join('\n') : 'None.'}

## Answers longer than their condition allows

A model that thinks is sent with extra output room for its thinking, so it isn't cut off where Sonnet 4.6 wouldn't be. These visible answers used more than the condition's own limit, which Sonnet 4.6 couldn't have done:

${overLimit.length ? overLimit.map((r) => `- ${r.callId}: ${r.overLimit!.visible} tokens, limit ${r.overLimit!.limit}`).join('\n') : 'None.'}

## How costs were counted

- Each call's cost comes from the provider's own usage block: plain input, cache reads, cache writes and output tokens (reasoning tokens are part of output) at the verified prices.
- Before each attempt, its worst case (all input at the dearest rate it could be billed, plus every output token allowed) was reserved against the cap; a call that could pass the cap was not sent. A call whose real cost passed its reserved worst case would have stopped the run.
- Before each sample, its ceiling (up to 12 sections and every output at its limit, with its check) had to fit in what remained, so no sample was left half-written for lack of budget.
- Retries are separate attempts, each reserved and settled. Error responses (HTTP errors) generate nothing and are counted at zero. An attempt with no response at all is counted at its worst case, and so is a call that was interrupted before it was settled (a crash or a stopped run): its reservation was written down before it was sent.
- A usage block that couldn't be priced with certainty (another tier or model, unknown fields that change the price) stops the run after charging the worst case.
- Models that think before answering (Claude Sonnet 5.5, Opus 5.5 and Haiku 5.5; GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna), each at its provider's default effort, are sent with twice the condition's output limit plus 4,000 tokens, because their thinking counts toward the limit; the worst case reserved for them covers all of it, and their thinking is counted in their cost. Claude Sonnet 4.6 runs without thinking, as Lyceo does today.
- Each provider's share is kept under its own spend limit, less a reserve: a sample starts only if its own calls fit under its model's provider's limit and its check under the checker's.

## What this count is

The budget is enforced by this harness on its own count, not by the providers. The count is the usage each provider reported for each call, priced at the published list prices verified on the date above. It is not an invoice: a price change, billing rounding, taxes, credits, or usage a provider billed but didn't report back (for example a request it finished after the connection dropped, which the harness counts at its worst case but can't see) can make the bill differ. The worst-case reservations bound what the harness lets itself send; they don't bound what a provider can charge. For a limit the providers enforce themselves, run the benchmark with keys from a dedicated Anthropic workspace and a dedicated OpenAI project, each with its own spend limit, and compare this report with their usage pages after each run.
`
  writeFileSync(join(opts.dir, 'report.md'), md)
  writeFileSync(
    join(opts.dir, 'summary.json'),
    JSON.stringify(
      {
        runId: opts.runId,
        mode: opts.mode,
        phase: opts.phase,
        pricingVerifiedOn: PRICING.verifiedOn,
        countedThisRunUsd: runCharged,
        countedLedgerUsd: opts.ledger.spentUsd,
        countNote: 'Harness count from provider-reported usage at verified list prices; not an invoice.',
        capUsd: opts.ledger.capUsd,
        samples: opts.samples.map((s) => ({
          key: s.key,
          materialId: s.materialId,
          condition: s.condition,
          model: s.model,
          replicate: s.replicate,
          reused: bySample(s).length === 0,
          status: s.status,
          answersOverLimit: bySample(s).filter((r) => r.overLimit).length,
          problems: s.problems,
          chargedUsd: charged(bySample(s)),
          tokens: tokens(bySample(s)),
          checks: opts.checks.get(s.key),
          usage: s.usage ?? null,
          checkerErrors: opts.verdicts.get(s.key)?.verdict?.errors.length ?? null,
        })),
      },
      null,
      2,
    ),
  )
  return { runCharged }
}
