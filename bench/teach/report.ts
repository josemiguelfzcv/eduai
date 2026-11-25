import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SampleChecks, Verdict } from './checks'
import type { Ledger } from './ledger'
import type { CallRecord } from './models'
import type { Sample } from './pipeline'
import { MODELS, PRICING } from './pricing'

// The run's private report: tokens and cost per call, per sample and per step, the automatic checks, and every call
// that didn't finish. It names conditions and models, so read it after rating the blind samples.

const usd = (n: number) => `USD ${n.toFixed(4)}`
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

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
  const charged = (rs: CallRecord[]) => sum(rs.map((r) => (r.costUsd === null ? r.worstUsd : r.costUsd)))
  const sampleRows = opts.samples.map((s) => {
    const rs = bySample(s)
    const t = tokens(rs)
    const verify = opts.records.filter((r) => r.callId === `verify/${s.key}`)
    return `| ${s.materialId} | ${s.condition} | ${s.model} | ${s.replicate} | ${rs.length} | ${t.input} | ${t.cacheRead} | ${t.cacheWrite} | ${t.output} | ${t.reasoning} | ${usd(charged(rs))} | ${usd(charged(verify))} | ${rs.filter((r) => r.status === 'truncated').length} | ${rs.length ? s.status : `${s.status} (reused)`} |`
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
  const unfinished = opts.records.filter((r) => r.status !== 'ok')
  const overLimit = opts.records.filter((r) => r.overLimit)
  const runCharged = opts.ledger.runSpentUsd
  const models = [...new Set(opts.records.map((r) => r.model))]
  const md = `# Teaching benchmark ${opts.runId}

${opts.mode === 'dry' ? '**Dry run.** Every model answer came from a fake provider; tokens and costs are simulated and say nothing about real costs.\n\n' : ''}- Phase: ${opts.phase}
- Models called: ${models.map((m) => `${m} (${MODELS[m]?.name ?? '?'})`).join(', ')}
- Prices verified ${PRICING.verifiedOn}: ${PRICING.sources.anthropic}, ${PRICING.sources.openai}
- Counted against the budget in this run: ${usd(runCharged)}. In this ledger, all runs: ${usd(opts.ledger.spentUsd)} of the USD ${opts.ledger.capUsd.toFixed(2)} ceiling (USD ${opts.ledger.marginUsd.toFixed(2)} of it kept in reserve). These are the harness's own figures, computed from the usage each provider reported at the prices verified ${PRICING.verifiedOn}; each provider's bill is the final word (see "What this count is" below).
${opts.notes.map((n) => `- ${n}`).join('\n')}

## Cost by sample

| Material | Condition | Model | Replicate | Attempts | Input | Cache read | Cache write | Output | of which reasoning | Teaching (counted) | Its check (counted) | Cut off | Sample |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${sampleRows.join('\n')}

Teaching is the sample's own calls; its check is the mathematical check of it. Page transcriptions (condition D) are counted by step below. A reused sample was paid for in the run it came from.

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
- Models that think before answering (Claude Sonnet 5.5 and Opus 5.5, GPT-6.2 Sol) are sent with twice the condition's output limit plus 4,000 tokens, because their thinking counts toward the limit; the worst case reserved for them covers all of it. Claude Sonnet 4.6 runs without thinking, as Lyceo does today.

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
          checkerErrors: opts.verdicts.get(s.key)?.verdict?.errors.length ?? null,
        })),
      },
      null,
      2,
    ),
  )
  return { runCharged }
}
