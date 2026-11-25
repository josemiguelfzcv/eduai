import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { explanationRequest, outlineRequest, sectionRequest, studentNotesText } from '../app/lib/server/prompts'
import { assertSmokeTested, EXPERIMENT_CEILING_USD, LIMITS, paidPreflight, phaseOptions, PROVIDER_LIMITS_USD, PROVIDER_RESERVE_USD, runCommand, SAFETY_MARGIN_USD, smoke } from '../bench/teach/cli'
import { changedInputs, forgetTeachingFingerprints, PART_LABELS, sampleInputs } from '../bench/teach/fingerprint'
import { loadMaterial, manifestSchema } from '../bench/teach/materials'
import { PrivatePathError, privatePath } from '../bench/teach/privacy'
import { CANDIDATES, COMPARED, FIXED_MODEL, MODELS, PRODUCTION_MODEL } from '../bench/teach/pricing'
import { formulaErrors, citedPages, sampleChecks, verifierFor } from '../bench/teach/checks'
import { B_LIMITS, CONDITIONS, digestOf, replaceOnce, skillContext, type Plan } from '../bench/teach/conditions'
import { fakeProviders } from '../bench/teach/fake'
import { assertLedgerCoversRuns, BudgetExceededError, Ledger, LedgerError, ledgerSummary, uncountedRuns } from '../bench/teach/ledger'
import { lessonInput, mistakeCases, syntheticMaterial } from '../bench/teach/materials'
import { callModel, modelClients, schemaChars, StopRunError, type CallRecord } from '../bench/teach/models'
import { lyceoPages, pageRisks, renderPage, syntheticPdf } from '../bench/teach/pdf'
import {
  anthropicCost,
  assertPricingFresh,
  expectedUsd,
  openaiCost,
  outputRoom,
  priceOf,
  StalePricingError,
  UnknownModelError,
  UnmeasuredUsageError,
  worstCaseUsd,
} from '../bench/teach/pricing'
import { estimateRun, EXPECTED_SECTIONS, LIKELY_FACTOR, MAX_SECTIONS, plannedReading, sampleCeiling, sampleExpected } from '../bench/teach/plan'
import { CRITERIA, HEADLINE, parseCsv, readKey, scoreRatings, type KeyEntry } from '../bench/teach/review'
import { batchesOf, isReusable, previewReuse, runExperiment, validatePhase } from '../bench/teach/runner'
import type { SampleUsage } from '../bench/teach/pipeline'
import type { SampleChecks } from '../bench/teach/checks'

process.env.LYCEO_USAGE_LOG = 'off'
const tmp = () => mkdtempSync(join(tmpdir(), 'bench-teach-'))

describe('pricing: Claude usage', () => {
  const ctx = { maxOutputTokens: 5000 }
  test('input and output at the verified prices', () => {
    const p = anthropicCost('claude-sonnet-4-6', { input_tokens: 10_000, output_tokens: 2_000 }, ctx)
    assert.equal(p.usd, 0.06) // 10k × $3 + 2k × $15 per million
    assert.equal(p.stop, undefined)
  })
  test('cache reads and writes by lifetime; an unknown lifetime is charged at the 1-hour rate', () => {
    const split = anthropicCost(
      'claude-opus-5-5',
      { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 3000, cache_creation: { ephemeral_5m_input_tokens: 2000, ephemeral_1h_input_tokens: 1000 } },
      ctx,
    )
    // 1k × 4 + 10k × 0.2 + 2k × 5 + 1k × 8 + 100 × 20, per million
    assert.equal(split.usd, (4000 + 2000 + 10_000 + 8000 + 2000) / 1e6)
    const unsplit = anthropicCost('claude-opus-5-5', { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1000 }, ctx)
    assert.equal(unsplit.usd, 8000 / 1e6)
    assert.match(unsplit.notes.join(), /1-hour rate/)
  })
  test('US-only routing costs 1.1x', () => {
    assert.equal(anthropicCost('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 0, inference_geo: 'us' }, ctx).usd, 2.2)
  })
  test('Haiku 5.5: its own prices, and a prompt over 100,000 tokens (cache included) pays the higher ones for all of it', () => {
    // 50k × $0.10 + 2k × $0.50, per million
    assert.equal(anthropicCost('claude-haiku-5-5', { input_tokens: 50_000, output_tokens: 2000 }, ctx).usd, 0.006)
    // 60k plain + 50k cache reads is over 100k: 60k × $0.50 + 50k × $0.05 + 2k × $2.50, per million
    assert.equal(anthropicCost('claude-haiku-5-5', { input_tokens: 60_000, cache_read_input_tokens: 50_000, output_tokens: 2000 }, ctx).usd, 0.0375)
  })
  test('anything that changes the price in ways it cannot see stops the run', () => {
    const bad = [
      { input_tokens: 1, output_tokens: 1, service_tier: 'priority' },
      { input_tokens: 1, output_tokens: 1, iterations: [{ type: 'fallback_message', model: 'claude-haiku-5-5', input_tokens: 1, output_tokens: 1 }] },
      { input_tokens: 1, output_tokens: 1, server_tool_use: { web_search_requests: 1 } },
      { input_tokens: 1, output_tokens: 1, inference_geo: 'eu' },
      { output_tokens: 1 },
      null,
    ]
    for (const raw of bad) assert.throws(() => anthropicCost('claude-sonnet-4-6', raw, ctx), UnmeasuredUsageError)
    assert.throws(() => anthropicCost('claude-sonnet-4-6', { input_tokens: 1, output_tokens: 1 }, { ...ctx, responseModel: 'claude-haiku-5-5' }), UnmeasuredUsageError)
  })
  test('more output than allowed is priced, then stops the run', () => {
    assert.match(anthropicCost('claude-sonnet-4-6', { input_tokens: 1, output_tokens: 6000 }, ctx).stop!, /above the 5000 allowed/)
  })
})

describe('pricing: OpenAI usage', () => {
  const ctx = { serviceTier: 'default', maxOutputTokens: 12_000 }
  test('reasoning is part of output; cached and written input each billed once', () => {
    const p = openaiCost(
      'gpt-6.2-sol',
      { input_tokens: 10_000, input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 2000 }, output_tokens: 3000, output_tokens_details: { reasoning_tokens: 2000 } },
      ctx,
    )
    // 4k plain × $2 + 4k cached × $0.10 + 2k written × $2.50 + 3k output × $10, per million
    assert.equal(p.usd, (8000 + 400 + 5000 + 30_000) / 1e6)
    assert.deepEqual(p.tokens, { input: 4000, cacheRead: 4000, cacheWrite: 2000, output: 3000, reasoning: 2000 })
  })
  test('unreported cache writes are charged at the cache-write rate', () => {
    const p = openaiCost('gpt-6.2-sol', { input_tokens: 1000, output_tokens: 0 }, ctx)
    assert.equal(p.usd, 2500 / 1e6)
  })
  test('GPT-6.1 Terra and GPT-6 Luna at their own Standard prices', () => {
    const usage = { input_tokens: 10_000, input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 2000 }, output_tokens: 3000, output_tokens_details: { reasoning_tokens: 1000 } }
    // Terra: 4k × $1 + 4k × $0.05 + 2k × $1.25 + 3k × $5; Luna: 4k × $0.10 + 4k × $0.01 + 2k × $0.125 + 3k × $0.50, per million
    assert.equal(openaiCost('gpt-6.1-terra', usage, ctx).usd, (4000 + 200 + 2500 + 15_000) / 1e6)
    assert.equal(openaiCost('gpt-6-luna', usage, ctx).usd, (400 + 40 + 250 + 1500) / 1e6)
    assert.equal(openaiCost('gpt-6-luna', { input_tokens: 300_000, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }, output_tokens: 0 }, ctx).usd, 0.06)
  })
  test('prompts over 272k tokens use long-context prices', () => {
    assert.equal(openaiCost('gpt-6.2-sol', { input_tokens: 300_000, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }, output_tokens: 0 }, ctx).usd, 1.2)
  })
  test('a tier other than Standard, or inconsistent counts, stop the run', () => {
    assert.throws(() => openaiCost('gpt-6.2-sol', { input_tokens: 1, output_tokens: 1 }, { ...ctx, serviceTier: 'priority' }), UnmeasuredUsageError)
    assert.throws(() => openaiCost('gpt-6.2-sol', { input_tokens: 1, output_tokens: 1 }, { ...ctx, serviceTier: undefined }), UnmeasuredUsageError)
    assert.match(openaiCost('gpt-6.2-sol', { input_tokens: 1, output_tokens: 1, output_tokens_details: { reasoning_tokens: 5 } }, ctx).stop!, /more reasoning/)
  })
})

describe('pricing: models, freshness and budgets', () => {
  test('a model without a verified price cannot be used', () => {
    assert.throws(() => priceOf('claude-fable-5-2'), UnknownModelError)
  })
  test('prices older than two weeks are refused', () => {
    assertPricingFresh(new Date('2026-11-30'))
    assert.throws(() => assertPricingFresh(new Date('2026-12-20')), StalePricingError)
  })
  test('the worst case covers the expected cost of every candidate', () => {
    assert.deepEqual([...CANDIDATES], [PRODUCTION_MODEL, ...COMPARED])
    assert.equal(CANDIDATES.length, 7)
    for (const model of CANDIDATES) {
      const worst = worstCaseUsd(model, { promptChars: 40_000, images: 1, maxOutputTokens: 5000 })
      const expected = expectedUsd(model, { promptChars: 40_000, images: 1, outputTokens: 5000 })
      assert.ok(worst > expected, `${model}: worst ${worst} <= expected ${expected}`)
    }
  })
})

describe('the ledger', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  const call = (callId: string, worstUsd: number) => ({ callId, attempt: 1, model: 'm', step: 'section', worstUsd })
  test('refuses a call that could pass the cap, and keeps counting across runs', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const one = new Ledger(file, { capUsd: 1 }, 'run-1')
    const r = one.reserve(call('a', 0.6))
    assert.throws(() => one.reserve(call('b', 0.5)), BudgetExceededError)
    one.settle(r, { status: 'ok', costUsd: 0.2 })
    const two = new Ledger(file, { capUsd: 1 }, 'run-2')
    assert.ok(near(two.spentUsd, 0.2))
    const u = two.reserve(call('c', 0.3))
    two.settle(u, { status: 'unmeasured', costUsd: null })
    assert.ok(near(two.spentUsd, 0.5), 'an unmeasured call is charged at its worst case')
    assert.equal(two.runEntries.filter((e) => e.status !== 'reserved').length, 1)
    assert.ok(near(two.runSpentUsd, 0.3))
  })
  test('the safety margin is never reserved, and a run budget limits one run only', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const one = new Ledger(file, { capUsd: 1, marginUsd: 0.25, runCapUsd: 0.3 }, 'run-1')
    assert.ok(near(one.availableUsd, 0.3))
    one.settle(one.reserve(call('a', 0.3)), { status: 'ok', costUsd: 0.3 })
    assert.throws(() => one.reserve(call('b', 0.01)), BudgetExceededError, 'the run has spent its own budget')
    const two = new Ledger(file, { capUsd: 1, marginUsd: 0.25 }, 'run-2')
    assert.ok(near(two.availableUsd, 0.45), 'what is left of the cap, less the margin')
    assert.throws(() => two.reserve(call('c', 0.46)), BudgetExceededError)
    two.settle(two.reserve(call('d', 0.45)), { status: 'ok', costUsd: 0.45 })
    assert.ok(two.spentUsd <= 1 - 0.25 + 1e-9)
    assert.throws(() => new Ledger(file, { capUsd: 1, marginUsd: 1 }, 'x'), /margin/)
  })
  test('a call interrupted before it was settled stays charged at its worst case', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const crashed = new Ledger(file, { capUsd: 1 }, 'run-1')
    crashed.settle(crashed.reserve(call('a', 0.2)), { status: 'ok', costUsd: 0.1 })
    crashed.reserve(call('b', 0.4)) // the process dies here, mid-call
    assert.ok(near(crashed.spentUsd, 0.1) && near(crashed.reservedUsd, 0.4), 'in flight: reserved, not yet spent')
    const after = new Ledger(file, { capUsd: 1 }, 'run-2')
    assert.ok(near(after.spentUsd, 0.5))
    assert.ok(near(after.availableUsd, 0.5))
    const summary = ledgerSummary(after.allEntries)
    assert.equal(summary.unsettled, 1)
    assert.ok(near(summary.totalUsd, 0.5))
  })
  test('one paid run at a time; a lock left by a crashed run is cleared', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const first = new Ledger(file, { capUsd: 1 }, 'run-1', { lock: true })
    assert.throws(() => new Ledger(file, { capUsd: 1 }, 'run-2', { lock: true }), LedgerError)
    first.release()
    const dead = spawnSync(process.execPath, ['-e', '']).pid
    writeFileSync(`${file}.lock`, JSON.stringify({ pid: dead, run: 'crashed', at: new Date().toISOString() }))
    const third = new Ledger(file, { capUsd: 1 }, 'run-3', { lock: true })
    assert.match(readFileSync(`${file}.lock`, 'utf8'), /run-3/)
    third.release()
    assert.ok(!existsSync(`${file}.lock`))
  })
  test('a ledger that can’t be read in full stops everything', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const one = new Ledger(file, { capUsd: 1 }, 'run-1')
    one.settle(one.reserve(call('a', 0.2)), { status: 'ok', costUsd: 0.1 })
    appendFileSync(file, '{"at":"2026-11-24T00:00:00Z","run":"run-1","rid":"run-1#3","callId":"b","model"')
    assert.throws(() => new Ledger(file, { capUsd: 1 }, 'run-2', { lock: true }), LedgerError)
    assert.ok(!existsSync(`${file}.lock`), 'and it doesn’t keep the lock')
    writeFileSync(file, '{"at":"x","run":"r","rid":"r#1","callId":"a","status":"ok","worstUsd":1,"costUsd":null,"chargedUsd":-5}\n')
    assert.throws(() => new Ledger(file, { capUsd: 1 }, 'run-2'), LedgerError, 'a negative charge is not a charge')
  })
  test('a new ceiling keeps everything counted under the old one: it changes what may be spent, never what was', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const under20 = new Ledger(file, { capUsd: 20, marginUsd: 0.5 }, 'run-1')
    under20.settle(under20.reserve(call('a', 4)), { status: 'ok', costUsd: 3.2 })
    under20.settle(under20.reserve(call('b', 0.4)), { status: 'unmeasured', costUsd: null })
    under20.reserve(call('c', 0.3)) // the process dies here, mid-call
    assert.throws(() => under20.reserve(call('d', 16)), BudgetExceededError, 'more than the old ceiling left')
    const written = readFileSync(file, 'utf8')
    const under25 = new Ledger(file, { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }, 'run-2')
    assert.equal(readFileSync(file, 'utf8'), written, 'opening the ledger under another ceiling writes nothing')
    assert.ok(near(under25.spentUsd, 3.9), 'the settled call, the unmeasured one and the interrupted one at their worst cases')
    assert.equal(ledgerSummary(under25.allEntries).unsettled, 1)
    assert.ok(near(under25.availableUsd, 25 - 0.5 - 3.9))
    assert.throws(() => under25.reserve(call('e', 20.61)), BudgetExceededError, 'the new ceiling holds for the whole count')
    under25.settle(under25.reserve(call('f', 20.6)), { status: 'ok', costUsd: 20.6 })
    assert.ok(near(under25.spentUsd, 24.5) && under25.availableUsd < 1e-9, 'the reserve is never spent')
    // A ceiling below what was spent leaves nothing to spend, and forgives nothing.
    const lower = new Ledger(file, { capUsd: 20, marginUsd: 0.5 }, 'run-3')
    assert.ok(near(lower.spentUsd, 24.5) && lower.availableUsd < 0)
    assert.throws(() => lower.reserve(call('g', 0.0001)), BudgetExceededError)
  })
  test('each provider is kept under its own limit, across runs, with the total under the cap', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const limits = { capUsd: 25, marginUsd: 0.5, providerCapsUsd: { anthropic: 17.75, openai: 6.75 } }
    const on = (model: string, callId: string, worstUsd: number) => ({ callId, attempt: 1, model, step: 'section', worstUsd })
    const one = new Ledger(file, limits, 'run-1')
    one.settle(one.reserve(on('gpt-6.2-sol', 'a', 6)), { status: 'ok', costUsd: 6 })
    one.reserve(on('gpt-6-luna', 'b', 0.5)) // the process dies here, mid-call
    const two = new Ledger(file, limits, 'run-2')
    assert.ok(near(two.providerSpentUsd('openai'), 6.5) && near(two.providerSpentUsd('anthropic'), 0), 'the interrupted call counts against OpenAI')
    assert.ok(near(two.availableFor('openai'), 0.25))
    assert.ok(near(two.availableFor('anthropic'), 17.75), 'the other provider keeps its whole share')
    assert.throws(() => two.reserve(on('gpt-6.1-terra', 'c', 0.3)), /what remains for OpenAI/)
    two.settle(two.reserve(on('claude-haiku-5-5', 'd', 1)), { status: 'ok', costUsd: 1 })
    assert.equal(two.shortfall({ anthropic: 2, openai: 0.2 }), null)
    assert.match(two.shortfall({ anthropic: 2, openai: 0.3 })!, /USD 0\.30 for OpenAI didn't fit in the USD 0\.25 left under that provider's limit/)
    assert.match(two.shortfall({ anthropic: 17 })!, /for Anthropic didn't fit in the USD 16\.75 left/)
    assert.match(two.shortfall({ anthropic: 18 })!, /^USD 18\.00 didn't fit in the USD 17\.00 left$/, 'past the total, the cap is what binds')
    assert.ok(near(two.availableFor(undefined), two.availableUsd), 'a model without a price row counts only against the cap')
  })
  test('the count can’t be reset by deleting the ledger or putting an older copy back', () => {
    const dir = tmp()
    const runs = join(dir, 'runs')
    const paid = '2026-11-25T10-00-00-000Z-paid-conditions'
    const dry = '2026-11-25T11-00-00-000Z-dry-conditions'
    const record = (costUsd: number | null) => JSON.stringify({ callId: 'x', step: 'section', model: 'm', attempt: 1, status: 'ok', costUsd, worstUsd: 1, latencyMs: 1, notes: [] })
    mkdirSync(join(runs, paid), { recursive: true })
    mkdirSync(join(runs, dry))
    writeFileSync(join(runs, paid, 'calls.jsonl'), `${record(1.2)}\n${record(0.3)}\n${record(null)}\n{"callId":"cut sh`)
    writeFileSync(join(runs, dry, 'calls.jsonl'), `${record(9)}\n`)
    assert.deepEqual(uncountedRuns([], runs), [`${paid} (its calls cost USD 1.5000; the ledger counts USD 0.0000)`], 'a dry run’s fake costs aren’t spending')
    const file = join(dir, 'ledger.jsonl')
    assert.throws(() => assertLedgerCoversRuns({ file, allEntries: [] }, runs), /is missing or empty, yet earlier paid runs recorded/)
    const ledger = new Ledger(file, { capUsd: 25 }, paid)
    ledger.settle(ledger.reserve(call('a', 1.2)), { status: 'ok', costUsd: 1.2 })
    assert.throws(() => assertLedgerCoversRuns(ledger, runs), /counts less than earlier paid runs recorded/)
    ledger.settle(ledger.reserve(call('b', 0.3)), { status: 'ok', costUsd: 0.3 })
    ledger.settle(ledger.reserve(call('c', 1)), { status: 'unmeasured', costUsd: null })
    assertLedgerCoversRuns(ledger, runs)
    assert.deepEqual(uncountedRuns(ledger.allEntries, join(dir, 'no-runs-yet')), [])
  })
})

describe('a model call with its accounting', () => {
  const material = syntheticMaterial()
  async function setup(fetcher?: typeof fetch) {
    const fake = fakeProviders()
    const records: CallRecord[] = []
    const ledger = new Ledger(join(tmp(), 'ledger.jsonl'), { capUsd: 5 }, 'test')
    const ctx = { ledger, modelFor: modelClients({ anthropicKey: 'k', openaiKey: 'k', fetch: fetcher ?? fake.fetch }), record: (r: CallRecord) => records.push(r), sleep: async () => {} }
    return { fake, records, ledger, ctx }
  }
  test('an answer is charged at its real cost, read from the usage block', async () => {
    const { records, ledger, ctx } = await setup()
    const m = await material
    const req = CONDITIONS.A.outline(lessonInput(m))
    const res = await callModel({ callId: 'x/outline', step: 'outline', model: 'claude-sonnet-4-6', ...req }, ctx)
    assert.equal(res.status, 'ok')
    assert.ok((res.object as { sections: unknown[] }).sections.length > 0)
    assert.equal(records.length, 1)
    assert.ok(records[0].costUsd! > 0 && records[0].costUsd! < records[0].worstUsd)
    assert.ok(Math.abs(ledger.spentUsd - records[0].costUsd!) < 1e-12)
    // The schema it sends with a structured request is part of the worst case.
    const without = worstCaseUsd('claude-sonnet-4-6', { promptChars: req.system.length + req.prompt.length, images: 0, maxOutputTokens: req.maxOutputTokens })
    const withSchema = worstCaseUsd('claude-sonnet-4-6', { promptChars: req.system.length + req.prompt.length + schemaChars(req.schema!), images: 0, maxOutputTokens: req.maxOutputTokens })
    assert.ok(Math.abs(records[0].worstUsd - withSchema) < 1e-12 && withSchema > without)
  })
  test('an overloaded answer is retried, and the error response costs nothing', async () => {
    const { records, ctx } = await setup()
    const m = await material
    const input = lessonInput(m)
    const plan = CONDITIONS.A.readPlan({ sections: [{ title: 'One', goal: 'g', kind: 'concept', skillIds: [1], pages: [1], minutes: 5 }] }, input)
    const res = await callModel({ callId: 'x/s1', step: 'section', model: 'claude-sonnet-4-6', ...CONDITIONS.A.section(input, plan, 's1', new Map()) }, ctx)
    assert.equal(res.status, 'ok')
    assert.deepEqual(records.map((r) => r.status), ['error-response', 'ok'])
    assert.equal(records[0].costUsd, 0)
  })
  test('an answer cut off by its output limit is reported as truncated, with its finish reason', async () => {
    const { records, ctx } = await setup()
    const m = await material
    const input = lessonInput(m)
    const plan = CONDITIONS.A.readPlan(
      { sections: ['One', 'Two', 'Three'].map((title) => ({ title, goal: 'g', kind: 'concept', skillIds: [1], pages: [1], minutes: 5 })) },
      input,
    )
    // The fake answers an overloaded error to the first section request it sees; the third section of A overruns.
    await callModel({ callId: 'warm', step: 'section', model: 'claude-sonnet-4-6', ...CONDITIONS.A.section(input, plan, 's1', new Map()) }, ctx)
    const res = await callModel({ callId: 'x/s3', step: 'section', model: 'claude-sonnet-4-6', ...CONDITIONS.A.section(input, plan, 's3', new Map()) }, ctx)
    assert.equal(res.status, 'truncated')
    assert.equal(res.finishReason, 'length')
    assert.equal(records.at(-1)!.tokens!.output, 5000)
  })
  test('usage it cannot price stops the run and is charged at the worst case', async () => {
    const real = fakeProviders()
    const priority: typeof fetch = async (input, init) => {
      const res = await real.fetch(input, init)
      const body = (await res.json()) as { usage: Record<string, unknown> }
      body.usage.service_tier = 'priority'
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const { ledger, ctx } = await setup(priority)
    const m = await material
    const req = CONDITIONS.A.outline(lessonInput(m))
    await assert.rejects(callModel({ callId: 'x', step: 'outline', model: 'claude-sonnet-4-6', ...req }, ctx), StopRunError)
    assert.ok(
      Math.abs(ledger.spentUsd - worstCaseUsd('claude-sonnet-4-6', { promptChars: req.system.length + req.prompt.length + schemaChars(req.schema!), images: 0, maxOutputTokens: req.maxOutputTokens })) < 1e-9,
    )
  })
  test('a real cost above its reserved worst case is charged and stops the run', async () => {
    const real = fakeProviders()
    const inflated: typeof fetch = async (input, init) => {
      const res = await real.fetch(input, init)
      const body = (await res.json()) as { usage: Record<string, unknown> }
      body.usage.input_tokens = 5_000_000
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const { ledger, records, ctx } = await setup(inflated)
    const m = await material
    await assert.rejects(callModel({ callId: 'x', step: 'outline', model: 'claude-sonnet-4-6', ...CONDITIONS.A.outline(lessonInput(m)) }, ctx), /exceeded its reserved worst case/)
    assert.equal(records.at(-1)!.status, 'over-reserve')
    assert.ok(Math.abs(ledger.spentUsd - 15) < 0.01, 'the real cost (5M input tokens at USD 3/M) is what was charged')
  })
  test('an OpenAI answer that doesn’t fit its schema is still priced, from the raw response', async () => {
    const real = fakeProviders()
    const garble = (dropTier: boolean): typeof fetch => async (input, init) => {
      const res = await real.fetch(input, init)
      const body = (await res.json()) as { output: { type: string; content?: { text: string }[] }[]; service_tier?: string }
      for (const o of body.output) if (o.type === 'message') o.content![0].text = 'Here is the plan: {"sections": ['
      if (dropTier) delete body.service_tier
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const m = await material
    const req = CONDITIONS.A.outline(lessonInput(m))
    const ok = await setup(garble(false))
    const res = await callModel({ callId: 'x', step: 'outline', model: 'gpt-6.2-sol', ...req }, ok.ctx)
    assert.equal(res.status, 'invalid-output')
    assert.ok(ok.records[0].costUsd! > 0)
    const unknown = await setup(garble(true))
    await assert.rejects(callModel({ callId: 'x', step: 'outline', model: 'gpt-6.2-sol', ...req }, unknown.ctx), StopRunError, 'without the tier it can’t be priced')
  })
  test('the 5.5 Claude models are sent their effort, room to think, and no forced tool; a thinking-only overrun isn’t flagged', async () => {
    const real = fakeProviders()
    const bodies: Record<string, unknown>[] = []
    const spy: typeof fetch = async (input, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      return real.fetch(input, init)
    }
    const { records, ctx } = await setup(spy)
    const m = await material
    const input = lessonInput(m)
    const plan = CONDITIONS.A.readPlan({ sections: [{ title: 'One', goal: 'g', kind: 'concept', skillIds: [1], pages: [1], minutes: 5 }] }, input)
    // An explanation in A is limited to 600 tokens; the model's thinking must not eat that room.
    const req = CONDITIONS.A.explanation(input, plan, new Map(), mistakeCases(m)[0])
    for (const model of ['claude-opus-5-5', 'claude-sonnet-5-5']) {
      const res = await callModel({ callId: `x/${model}`, step: 'explanation', model, ...req }, ctx)
      assert.equal(res.status, 'ok', model)
    }
    assert.deepEqual(bodies.map((b) => (b.output_config as { effort?: string }).effort), ['medium', 'high'])
    assert.ok(bodies.every((b) => b.max_tokens === outputRoom('claude-opus-5-5', req.maxOutputTokens) && !b.tool_choice && !b.thinking))
    assert.ok(records.every((r) => !r.overLimit), 'thinking tokens are not counted as the visible answer')
    assert.ok(records.every((r) => (r.tokens?.output ?? 0) > Math.ceil(String(r.callId).length)), 'thinking was billed as output')
  })
  test('a reasoning model gets room to reason; a visible answer longer than its condition allows is flagged', async () => {
    const real = fakeProviders()
    const sent: number[] = []
    const long: typeof fetch = async (input, init) => {
      sent.push(Number((JSON.parse(String(init?.body)) as { max_output_tokens: number }).max_output_tokens))
      const res = await real.fetch(input, init)
      const body = (await res.json()) as { usage: { output_tokens: number; output_tokens_details: { reasoning_tokens: number } } }
      body.usage.output_tokens = 2600
      body.usage.output_tokens_details.reasoning_tokens = 400
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const { records, ctx } = await setup(long)
    const m = await material
    const req = CONDITIONS.A.outline(lessonInput(m))
    await callModel({ callId: 'x', step: 'outline', model: 'gpt-6.2-sol', ...req }, ctx)
    assert.equal(req.maxOutputTokens, 2000)
    assert.deepEqual(sent, [outputRoom('gpt-6.2-sol', 2000)])
    assert.equal(outputRoom('gpt-6.2-sol', 2000), 8000)
    assert.equal(outputRoom('claude-sonnet-4-6', 2000), 2000, 'Sonnet 4.6 runs without thinking, as Lyceo does')
    assert.equal(outputRoom('claude-opus-5-5', 2000), 8000, 'Opus 5.5 always thinks')
    assert.equal(outputRoom('claude-sonnet-5-5', 2000), 8000, 'Sonnet 5.5 thinks by default')
    assert.deepEqual(records[0].overLimit, { visible: 2200, limit: 2000 })
  })
  test('a call that could pass the cap is never sent', async () => {
    let sent = 0
    const { ctx } = await setup((async () => {
      sent++
      throw new Error('should not be called')
    }) as typeof fetch)
    const tiny = new Ledger(join(tmp(), 'l.jsonl'), { capUsd: 0.0001 }, 't')
    const m = await material
    await assert.rejects(callModel({ callId: 'x', step: 'outline', model: 'claude-opus-5-5', ...CONDITIONS.A.outline(lessonInput(m)) }, { ...ctx, ledger: tiny }), BudgetExceededError)
    assert.equal(sent, 0)
  })
})

describe('the conditions', () => {
  const material = syntheticMaterial()
  const plan = (input: ReturnType<typeof lessonInput>): Plan =>
    CONDITIONS.C.readPlan(
      {
        concepts: [{ name: 'Moments from derivatives', dependsOn: ['MGF'], keyResult: "$M'(0) = E[X]$", mistakes: ['Setting t = 0 first.'] }],
        notation: [{ symbol: '$M_X(t)$', meaning: 'the MGF of X' }],
        sections: [
          { title: 'What an MGF is', goal: 'Define it.', kind: 'concept', skillIds: [1], pages: [1, 2], minutes: 5, concepts: [] },
          { title: 'Moments from derivatives', goal: 'Get moments.', kind: 'derivation', skillIds: [2], pages: [2, 3], minutes: 8, concepts: ['Moments from derivatives'] },
        ],
      },
      input,
    )
  test('A sends exactly what the app builds', async () => {
    const m = await material
    const input = lessonInput(m)
    assert.deepEqual(CONDITIONS.A.outline(input), outlineRequest({ courseName: input.courseName, lectureTitle: input.lectureTitle, skills: input.skills, pages: input.pages, graded: false }))
    const p = plan(input)
    const written = new Map([['s1', 'The first section.']])
    const notes = studentNotesText({ career: 'Computer Science', learningStyle: 'formal' }, [{ name: 'Moments from MGF derivatives', label: 'Needs practice', reason: 'The last answer was wrong.' }])
    assert.deepEqual(
      CONDITIONS.A.section(input, p, 's2', written),
      sectionRequest({ lectureTitle: input.lectureTitle, outline: p.outline, sectionId: 's2', skillNames: ['Moments from MGF derivatives'], previous: 'The first section.', pages: input.pages, notes, graded: false }),
    )
    const c = mistakeCases(m)[0]
    assert.deepEqual(CONDITIONS.A.explanation(input, p, written, c), explanationRequest({ ...c, skill: skillContext(input, c.skillId) }))
  })
  test('B differs from A only in the length limits', async () => {
    const m = await material
    const input = lessonInput(m)
    const p = plan(input)
    const written = new Map([['s1', 'The first section.']])
    const a = CONDITIONS.A.section(input, p, 's2', written)
    const b = CONDITIONS.B.section(input, p, 's2', written)
    assert.equal(b.prompt, a.prompt)
    assert.equal(
      b.system,
      a.system.replace(
        'as long as the section needs, usually 600 to 1600 words.',
        'as long as the section needs to make the idea understood, with no padding.',
      ),
    )
    assert.notEqual(b.system, a.system)
    assert.equal(b.maxOutputTokens, B_LIMITS.section.to)
    for (const c of mistakeCases(m)) {
      const ae = CONDITIONS.A.explanation(input, p, written, c)
      const be = CONDITIONS.B.explanation(input, p, written, c)
      assert.equal(be.prompt, ae.prompt)
      assert.ok(!/a short (explanation|worked example)/.test(be.system), 'B drops the length words')
      assert.ok(be.system.includes('Plain text only') && be.system.includes('copy a short quote'), 'B keeps every other rule')
      assert.equal(be.maxOutputTokens, B_LIMITS.explanation.to)
      const describe = (r: { schema?: unknown }) => (r.schema as { shape: { explanation: { description?: string } } }).shape.explanation.description
      assert.match(describe(ae)!, /^At most 80 words/)
      assert.match(describe(be)!, /no padding/)
    }
    assert.throws(() => replaceOnce('some prompt', 'usually 600 to 1600 words', 'x', 'section'), /wording changed/)
  })
  test('C carries the plan, what earlier sections taught, the whole previous section and the student’s mistakes', async () => {
    const m = await material
    const input = lessonInput(m)
    const p = plan(input)
    const first = ':::definition Moment generating function\n$M_X(t) = E[e^{tX}]$\n:::\n\n$$M_X\'(0) = E[X]$$\n\n' + 'Long text. '.repeat(400)
    const req = CONDITIONS.C.section(input, p, 's2', new Map([['s1', first]]))
    assert.match(req.prompt, /defined Moment generating function/)
    assert.match(req.prompt, /key equations \$M_X'\(0\) = E\[X\]\$/)
    assert.ok(req.prompt.includes(first.slice(-3000)), 'the whole previous section, not its last 1,500 characters')
    assert.match(req.prompt, /\$M_X\(t\)\$: the MGF of X/)
    assert.match(req.system, /set t = 0 before differentiating/)
    assert.equal(req.maxOutputTokens, 8000)
    const e = CONDITIONS.C.explanation(input, p, new Map([['s1', first], ['s2', 'Moments section text.']]), mistakeCases(m)[0])
    assert.match(e.prompt, /The lesson section that teaches this \("Moments from derivatives"\)/)
    assert.deepEqual(CONDITIONS.D.section(input, p, 's2', new Map([['s1', first]])), req)
    assert.ok(CONDITIONS.D.multimodal && !CONDITIONS.C.multimodal)
    assert.match(digestOf('s1', 'Intro', 'Plain text only.'), /no boxed definitions/)
  })
})

describe('reading the PDF', () => {
  test('pages are read as Lyceo reads them, and the pages that lose meaning are found', async () => {
    const pdf = syntheticPdf([
      { lines: ['Plain prose about moment generating functions, long enough to count as a page of text.'] },
      { lines: ['Definition', 'M X (t) = E', 'h', 'etX i', '= X', 'x'] },
      { lines: ['A plot.'], drawingSegments: 60 },
      { lines: ['Moments', 'Bernoulli 0.3 0.21', 'Poisson 4 4', 'Exponential 0.5 0.25'], image: true },
      { lines: ['More prose about sums of independent variables and why their generating functions multiply.'] },
    ])
    const pages = await lyceoPages(pdf)
    assert.equal(pages.length, 5)
    const risks = await pageRisks(pdf, pages)
    assert.deepEqual(risks.map((r) => r.reasons), [[], ['math'], ['drawing'], ['image', 'table'], []])
    const png = await renderPage(pdf, 4, 600)
    assert.deepEqual([...png.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47])
  })
})

describe('checks', () => {
  test('formulas that KaTeX can’t render are found; citations and quotes are checked', async () => {
    assert.equal(formulaErrors('Fine $x^2$ and $$\\frac{1}{2}$$', 'a').errors.length, 0)
    assert.equal(formulaErrors('Broken $\\frac{1}{$ here', 'a').errors.length, 1)
    assert.equal(formulaErrors('Costs USD 5 and $ 3 dollars', 'a').total, 0)
    assert.deepEqual(citedPages('see (p. 3) and (pp. 5-6) and (p. 9, 11)'), [3, 5, 6, 9, 11])
    const m = await syntheticMaterial()
    const sample = {
      key: 'k', materialId: m.manifest.id, condition: 'A' as const, model: 'claude-sonnet-4-6', replicate: 1, status: 'complete' as const, plan: null, transcribedPages: [], problems: [],
      sections: [{ id: 's1', title: 'One', kind: 'concept', status: 'ok' as const, text: "So $M'(0) = E[X]$ (p. 2) and (p. 99)." }],
      explanations: [{ caseId: 'm1', skillId: 2, status: 'ok' as const, explanation: 'x', page: 5, quote: 'the MGF of X + Y is the product of their MGFs', inMaterial: true }],
    }
    const c = sampleChecks(sample, m, m.pages)
    assert.deepEqual(c.citations.missingPages, [99])
    assert.deepEqual(c.quotes.notOnPage, [])
    assert.deepEqual(c.facts.map((f) => f.found), [true, false])
  })
})

describe('a whole run, with fake providers', () => {
  const base = { replicates: 1, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto' }
  test('phases keep one thing fixed', () => {
    assert.throws(() => validatePhase({ ...base, phase: 'conditions', conditions: ['A', 'B'], models: ['claude-sonnet-4-6', 'gpt-6.2-sol'] }), /exactly one model/)
    assert.throws(() => validatePhase({ ...base, phase: 'models', conditions: ['C', 'D'], models: ['claude-sonnet-4-6'] }), /exactly one condition/)
    assert.throws(() => validatePhase({ ...base, phase: 'conditions', conditions: ['A'], baseline: 'A', models: ['claude-sonnet-4-6'] }), /belongs to phase "models"/)
    assert.throws(() => validatePhase({ ...base, phase: 'models', conditions: ['C'], baseline: 'C', models: ['claude-sonnet-4-6'] }), /must differ/)
    assert.throws(() => validatePhase({ ...base, phase: 'models', conditions: ['C'], models: ['gpt-6.2-sol', 'gpt-6.2-sol'] }), /listed twice/)
  })
  test('repetitions: 1 to 5 at a time, after the first sample, of configurations named one by one', () => {
    const pairs = [{ condition: 'C' as const, model: 'claude-opus-5-5' }]
    assert.throws(() => validatePhase({ ...base, replicates: 0, phase: 'conditions', conditions: ['A'], models: ['claude-sonnet-4-6'] }), /1 to 5/)
    assert.throws(() => validatePhase({ ...base, replicates: 6, phase: 'conditions', conditions: ['A'], models: ['claude-sonnet-4-6'] }), /1 to 5/)
    assert.throws(() => validatePhase({ ...base, phase: 'repeat', conditions: [], models: [] }), /needs the configurations/)
    assert.throws(() => validatePhase({ ...base, phase: 'repeat', conditions: [], models: [], pairs, firstReplicate: 1 }), /start at replicate 2/)
    validatePhase({ ...base, phase: 'repeat', conditions: [], models: [], pairs, firstReplicate: 2, replicates: 2 })
  })
  test('the models phase makes its main condition on every model before any baseline', () => {
    const batches = batchesOf({ phase: 'models', conditions: ['D'], baseline: 'A', models: ['claude-sonnet-5-5', 'gpt-6.2-sol'], replicates: 1 })
    assert.deepEqual(
      batches.map((b) => b.map((c) => `${c.condition}/${c.model}`)),
      [['D/claude-sonnet-5-5', 'D/gpt-6.2-sol'], ['A/claude-sonnet-5-5', 'A/gpt-6.2-sol']],
    )
  })
  test('produces blind samples, a separate key, reports, and reuses page transcriptions', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const materials = [await syntheticMaterial()]
    const common = { mode: 'dry' as const, materials, outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15 }, replicates: 1, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl') }
    const one = await runExperiment({ ...common, phase: 'conditions', conditions: ['A', 'B', 'C', 'D'], models: ['claude-sonnet-4-6'] })
    assert.equal(one.stopped, null)
    assert.equal(one.samples.length, 4)
    const a = one.samples.find((s) => s.condition === 'A')!
    assert.equal(a.status, 'incomplete')
    assert.equal(a.sections.find((s) => s.status === 'truncated')?.finishReason, 'length')
    assert.ok(one.samples.filter((s) => s.condition !== 'A').every((s) => s.status === 'complete'))
    assert.ok(one.samples.find((s) => s.condition === 'D')!.transcribedPages.length > 0)
    const review = join(one.runDir, 'review')
    const html = readdirSync(join(review, materials[0].manifest.id)).map((f) => readFileSync(join(review, materials[0].manifest.id, f), 'utf8')).join('\n')
    assert.doesNotMatch(html, /claude-|gpt-|current (teaching )?architecture|deep teaching|production|condition [ABCD]\b/i)
    assert.ok(!existsSync(join(review, 'key.json')) && existsSync(join(one.runDir, 'key', 'key.json')))
    const key = readKey(join(one.runDir, 'key', 'key.json'))
    assert.deepEqual(key.map((k) => k.condition).sort(), ['A', 'B', 'C', 'D'])
    assert.match(readFileSync(join(one.runDir, 'report.md'), 'utf8'), /\| synthetic-mgf \| D \| claude-sonnet-4-6 \| 1 \|/)
    assert.ok(one.samples.every((s) => one.records.some((r) => r.callId === `verify/${s.key}`)), 'every sample was checked')
    const transcriptions = one.records.filter((r) => r.step === 'transcribe').length
    assert.ok(transcriptions > 0)
    const two = await runExperiment({ ...common, phase: 'models', conditions: ['D'], models: ['claude-sonnet-4-6', 'claude-opus-5-5', 'gpt-6.2-sol'], reuseDirs: [one.runDir] })
    assert.equal(two.records.filter((r) => r.step === 'transcribe').length, 0, 'the transcriptions were reused, not paid again')
    assert.equal(two.samples.length, 3)
    assert.ok(!two.records.some((r) => r.callId.startsWith('synthetic-mgf/D/claude-sonnet-4-6/')), 'phase one’s sample of the fixed model was reused')
    assert.ok(!two.records.some((r) => r.callId === 'verify/synthetic-mgf/D/claude-sonnet-4-6/r1'), 'and so was its check')
    assert.ok(two.records.some((r) => r.model === 'gpt-6.2-sol' && (r.tokens?.reasoning ?? 0) > 0))
    // Ratings: fill the sheet and score it by condition.
    const sheet = parseCsv(readFileSync(join(review, 'ratings.csv'), 'utf8'))
    const filled = [sheet[0].join(','), ...sheet.slice(1).map((r, i) => [r[0], r[1], ...Array(8).fill(String(2 + (i % 3))), ''].join(','))].join('\n')
    const ratingsFile = join(dir, 'filled.csv')
    writeFileSync(ratingsFile, filled)
    const summary = JSON.parse(readFileSync(join(one.runDir, 'summary.json'), 'utf8')) as { samples: { key: string; checks: never }[] }
    const scores = scoreRatings(readFileSync(ratingsFile, 'utf8'), key, new Map(summary.samples.map((s) => [s.key, s.checks])), 'condition')
    assert.deepEqual(scores.problems, [])
    assert.equal(scores.table.length, 4)
    assert.ok(scores.table.every((r) => r.headline !== null && r.words > 0))
    const bad = scoreRatings(`${sheet[0].join(',')}\n${sheet[1][0]},${sheet[1][1]},9,,,,,,,,`, key, new Map(), 'condition')
    assert.match(bad.problems.join(), /not 1 to 5/)
  })
  test('a sample is started only if it can be finished within the budget', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const material = await syntheticMaterial()
    const ceiling = (condition: 'A' | 'B') =>
      sampleCeiling({ material, pages: material.pages, cell: { condition, model: 'claude-opus-5-5', replicate: 1 }, verifier: verifierFor('claude-opus-5-5') }).totalUsd(EXPECTED_SECTIONS)
    // Room for the first sample's ceiling; after what it spent, not for the second's (B's limits are larger).
    assert.ok(ceiling('B') > ceiling('A'))
    const runCapUsd = ceiling('A') + 0.01
    const run = await runExperiment({
      mode: 'dry', phase: 'conditions', conditions: ['A', 'B'], models: ['claude-opus-5-5'], replicates: 1, materials: [material], outDir: dir, cacheDir: join(dir, 'cache'),
      limits: { capUsd: 15, runCapUsd }, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl'),
    })
    assert.equal(run.stopped, null)
    assert.deepEqual(run.samples.map((s) => s.condition), ['A'])
    assert.equal(run.skipped.length, 1)
    assert.match(run.skipped[0], /synthetic-mgf\/B\/claude-opus-5-5\/r1/)
    assert.ok(!run.records.some((r) => r.callId.includes('/B/')), 'nothing of the skipped sample was sent')
    assert.ok(run.records.some((r) => r.callId === 'verify/synthetic-mgf/A/claude-opus-5-5/r1'), 'the sample that was made was checked')
    assert.ok(run.ledger.runSpentUsd <= runCapUsd)
    assert.match(readFileSync(join(run.runDir, 'report.md'), 'utf8'), /Not started, so as not to leave a half-written sample/)
  })
  test('“likely” admission starts a sample strict admission wouldn’t; one that costs far more meets the cap cleanly', async () => {
    const material = await syntheticMaterial()
    const cell = { condition: 'C' as const, model: 'claude-opus-5-5', replicate: 1 }
    const checker = verifierFor(cell.model)
    const likelyStart = LIKELY_FACTOR * sampleExpected({ material, pages: material.pages, cell, verifier: checker }).totalUsd
    const strictStart = sampleCeiling({ material, pages: material.pages, cell, verifier: checker }).totalUsd(EXPECTED_SECTIONS)
    assert.ok(likelyStart < strictStart)
    const runCapUsd = likelyStart + 0.01
    const go = async (admission: 'strict' | 'likely', fetcher: typeof fetch) => {
      const dir = tmp()
      return runExperiment({ mode: 'dry', phase: 'conditions', conditions: ['C'], models: [cell.model], replicates: 1, materials: [material], outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15, runCapUsd }, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fetcher, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl'), admission })
    }
    const strict = await go('strict', fakeProviders().fetch)
    assert.equal(strict.samples.length, 0)
    assert.match(strict.skipped.join(), /ceiling/)
    const likely = await go('likely', fakeProviders().fetch)
    assert.equal(likely.samples.length, 1, 'started and finished at its usual cost')
    // An explanation that may write far more than expected: its own reservation no longer fits partway through.
    const original = CONDITIONS.C.explanation
    CONDITIONS.C.explanation = (...args) => ({ ...original(...args), maxOutputTokens: 100_000 })
    forgetTeachingFingerprints()
    try {
      const over = await go('likely', fakeProviders().fetch)
      assert.equal(over.samples.length, 0, 'a half-written sample is never kept')
      assert.match(String(over.stopped), /doesn't fit/)
      assert.match(over.skipped.join(), /met the budget partway; USD [0-9.]+ spent on it is lost/)
      assert.ok(over.ledger.runSpentUsd <= runCapUsd + 1e-9, 'the run budget held')
      assert.equal(ledgerSummary(over.ledger.allEntries).unsettled, 0)
    } finally {
      CONDITIONS.C.explanation = original
      forgetTeachingFingerprints()
    }
  })
  test('a sample starts only if its own calls fit under its provider’s limit and its check under the checker’s', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const material = await syntheticMaterial()
    const run = await runExperiment({
      mode: 'dry', phase: 'conditions', conditions: ['A'], models: ['claude-haiku-5-5'], replicates: 1, materials: [material], outDir: dir, cacheDir: join(dir, 'cache'),
      limits: { capUsd: 25, providerCapsUsd: { anthropic: 10, openai: 0.01 } }, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl'),
    })
    assert.equal(run.samples.length, 0)
    assert.match(run.skipped.join(), /for OpenAI didn't fit/, 'its check by GPT-6.2 Sol had no room')
    assert.equal(fake.calls.anthropic + fake.calls.openai, 0, 'nothing of it was sent')
  })
  test('each sample keeps what its own calls cost and how long they took, even when reused; scores put both beside quality', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const materials = [await syntheticMaterial()]
    const common = { mode: 'dry' as const, materials, outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15 }, replicates: 1, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl') }
    const one = await runExperiment({ ...common, phase: 'conditions', conditions: ['C'], models: ['claude-haiku-5-5'] })
    const usage = one.samples[0].usage!
    assert.ok(usage.usd > 0 && usage.explanations > 0 && usage.explanationsUsd > 0 && usage.explanationsUsd < usage.usd)
    assert.equal(usage.sectionSeconds.length, one.samples[0].sections.length)
    const two = await runExperiment({ ...common, phase: 'models', conditions: ['C'], models: ['claude-haiku-5-5', 'gpt-6-luna'], reuseDirs: [one.runDir] })
    const reused = two.samples.find((s) => s.model === 'claude-haiku-5-5')!
    assert.ok(!two.records.some((r) => r.callId.startsWith(`${reused.key}/`)), 'reused, not made again')
    assert.deepEqual(reused.usage, usage, 'and it kept its cost and times')
    assert.match(readFileSync(join(two.runDir, 'report.md'), 'utf8'), /## Cost and time per sample/)
    const summary = JSON.parse(readFileSync(join(two.runDir, 'summary.json'), 'utf8')) as { samples: { key: string; checks: SampleChecks; usage: SampleUsage }[] }
    assert.ok(summary.samples.every((s) => s.usage && s.usage.usd > 0))
    // Rate the four primary criteria 5, 4, 3, 2 and everything else 1: the headline is their mean, 3.5.
    const sheet = parseCsv(readFileSync(join(two.runDir, 'review', 'ratings.csv'), 'utf8'))
    const value: Record<string, string> = { correct: '5', understanding: '4', misconceptions: '3', transfer: '2' }
    const filled = [sheet[0].join(','), ...sheet.slice(1).map((r) => sheet[0].map((h, i) => (i < 2 ? r[i] : h === 'notes' ? '' : (value[h] ?? '1'))).join(','))].join('\n')
    assert.deepEqual(HEADLINE, ['correct', 'understanding', 'misconceptions', 'transfer'])
    const { table, problems } = scoreRatings(filled, readKey(join(two.runDir, 'key', 'key.json')), new Map(summary.samples.map((s) => [s.key, s.checks])), 'model', new Map(summary.samples.map((s) => [s.key, s.usage])))
    assert.deepEqual(problems, [])
    assert.equal(table.length, 2)
    for (const row of table) {
      assert.equal(row.headline, 3.5)
      assert.ok(row.usd! > 0 && row.explanationUsd! > 0 && row.sectionSeconds !== null && row.explanationSeconds !== null)
    }
  })
  test('a sample whose plan turns out too long for what remains is dropped after its plan', async () => {
    const dir = tmp()
    const real = fakeProviders()
    // The plan comes back with 12 sections instead of the usual 3.
    const longPlans: typeof fetch = async (input, init) => {
      const res = await real.fetch(input, init)
      const body = (await res.json()) as { content?: { type: string; input?: { sections?: unknown[] }; text?: string }[] }
      const grow = (o: { sections?: { title: string }[] }) => {
        if (Array.isArray(o.sections) && o.sections.length)
          o.sections = Array.from({ length: 12 }, (_, i) => ({ ...o.sections![i % o.sections!.length], title: `Part ${i + 1}` }))
        return o
      }
      for (const c of body.content ?? []) {
        if (c.type === 'tool_use' && c.input) c.input = grow(c.input as { sections?: { title: string }[] })
        if (c.type === 'text' && c.text?.includes('"sections"')) c.text = JSON.stringify(grow(JSON.parse(c.text)))
      }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const material = await syntheticMaterial()
    const bound = sampleCeiling({ material, pages: material.pages, cell: { condition: 'A', model: 'claude-opus-5-5', replicate: 1 }, verifier: verifierFor('claude-opus-5-5') })
    // Enough to start with a usual plan, not enough for the rest of a 12-section one.
    assert.ok(bound.afterPlanUsd(12) > bound.totalUsd(EXPECTED_SECTIONS))
    const run = await runExperiment({
      mode: 'dry', phase: 'conditions', conditions: ['A'], models: ['claude-opus-5-5'], replicates: 1, materials: [material], outDir: dir, cacheDir: join(dir, 'cache'),
      limits: { capUsd: 15, runCapUsd: bound.totalUsd(EXPECTED_SECTIONS) + 0.01 }, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: longPlans, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl'),
    })
    assert.equal(run.samples.length, 0)
    assert.match(run.skipped.join(), /stopped after its plan: its plan has 12 sections/)
    assert.deepEqual(run.records.map((r) => r.step), ['outline'], 'only the plan was paid for')
  })
  test('repetitions start with the samples that need the most room, so more of them fit', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const materials = [await syntheticMaterial()]
    const common = { mode: 'dry' as const, materials, outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15 }, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'none', ledgerFile: join(dir, 'ledger.jsonl') }
    const first = await runExperiment({ ...common, phase: 'models', conditions: ['C'], models: ['claude-sonnet-4-6', 'claude-opus-5-5'], replicates: 1 })
    const again = await runExperiment({
      ...common,
      phase: 'repeat',
      conditions: [],
      models: [],
      pairs: [
        { condition: 'C', model: 'claude-sonnet-4-6' },
        { condition: 'C', model: 'claude-opus-5-5' },
      ],
      replicates: 1,
      firstReplicate: 2,
      reuseDirs: [first.runDir],
    })
    assert.equal(again.records[0].model, 'claude-opus-5-5', 'the dearer configuration went first')
  })
  test('repetitions are numbered after the earlier samples and rated beside them', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const materials = [await syntheticMaterial()]
    const common = { mode: 'dry' as const, materials, outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15 }, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl') }
    const first = await runExperiment({ ...common, phase: 'conditions', conditions: ['C'], models: ['claude-sonnet-5-5'], replicates: 1 })
    const pairs = [{ condition: 'C' as const, model: 'claude-sonnet-5-5' }]
    await assert.rejects(runExperiment({ ...common, phase: 'repeat', conditions: [], models: [], pairs, replicates: 1, firstReplicate: 2 }), /only after its first sample exists/)
    const again = await runExperiment({ ...common, phase: 'repeat', conditions: [], models: [], pairs, replicates: 2, firstReplicate: 2, reuseDirs: [first.runDir] })
    assert.deepEqual(again.samples.map((s) => s.replicate).sort(), [1, 2, 3])
    assert.ok(!again.records.some((r) => r.callId.includes('/r1/')), 'the first sample was shown again, not made again')
    const key = readKey(join(again.runDir, 'key', 'key.json'))
    assert.deepEqual(key.map((k) => k.replicate).sort(), [1, 2, 3])
    assert.ok(key.every((k) => k.condition === 'C' && k.model === 'claude-sonnet-5-5'))
  })
})

describe('estimates', () => {
  test('page transcriptions already paid for are not counted again; the suggested run budget lets every sample start', async () => {
    const material = await syntheticMaterial()
    const base = { cells: [{ condition: 'D' as const, model: 'claude-opus-5-5', replicate: 1 }], transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', materials: [material], maxTranscribedPages: 40 }
    const fresh = await estimateRun(base)
    const cached = await estimateRun({ ...base, cached: () => true })
    assert.ok(fresh.lines.some((l) => l.step === 'transcribe'))
    assert.ok(!cached.lines.some((l) => l.step === 'transcribe'))
    assert.ok(cached.expectedUsd < fresh.expectedUsd)
    const bound = sampleCeiling({ material, pages: await plannedReading(material, 40), cell: base.cells[0], verifier: 'gpt-6.2-sol' })
    assert.ok(Math.abs(cached.largestStartUsd - bound.totalUsd(EXPECTED_SECTIONS)) < 1e-9)
    assert.ok(Math.abs(cached.ceilingUsd - bound.totalUsd(MAX_SECTIONS)) < 1e-9)
    assert.ok(Math.abs(cached.suggestedRunBudgetUsd - (cached.expectedUsd + cached.largestStartUsd)) < 1e-9)
    assert.ok(cached.expectedUsd < cached.largestStartUsd, 'a ceiling is far above what a sample is expected to cost')
  })
  test('D is priced from its page transcriptions, and every check of a lecture reads them once they exist', async () => {
    const material = await syntheticMaterial()
    const cell = (condition: 'C' | 'D') => ({ condition, model: 'claude-opus-5-5', replicate: 1 })
    const base = { transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', materials: [material], maxTranscribedPages: 40 }
    const transcribed = (await pageRisks(material.pdf, material.pages)).filter((r) => r.reasons.length).map((r) => r.n)
    const reading = await plannedReading(material, 40)
    assert.ok(transcribed.length > 0)
    for (const n of transcribed) assert.ok(reading.find((p) => p.n === n)!.text.length > material.pages.find((p) => p.n === n)!.text.length + 2000)
    const both = await estimateRun({ ...base, cells: [cell('C'), cell('D')], cached: () => true })
    const of = (e: typeof both, step: string, condition: string) => e.lines.find((l) => l.step === step && l.condition === condition)!.expectedUsd
    assert.ok(of(both, 'outline', 'D') > of(both, 'outline', 'C') && of(both, 'section', 'D') > of(both, 'section', 'C'), 'D sends the transcriptions')
    assert.ok(Math.abs(of(both, 'verify', 'C') - of(both, 'verify', 'D')) < 1e-9, 'both checks read the same pages')
    // Without D in the run, the checks read the text layer, or D's reading once all of it is cached.
    const textOnly = await estimateRun({ ...base, cells: [cell('C')] })
    const afterD = await estimateRun({ ...base, cells: [cell('C')], cached: () => true })
    assert.ok(of(afterD, 'verify', 'C') > of(textOnly, 'verify', 'C'))
    assert.ok(Math.abs(of(afterD, 'section', 'C') - of(textOnly, 'section', 'C')) < 1e-9, 'C still teaches from the text layer')
    // A real cached reading is used as it is.
    const long = material.pages.map((p) => ({ n: p.n, text: 'x'.repeat(20_000) }))
    const real = await estimateRun({ ...base, cells: [cell('D')], cached: () => true, reading: async () => long })
    assert.ok(of(real, 'outline', 'D') > of(both, 'outline', 'D'))
  })
})

describe('scoring', () => {
  test('by configuration, with the spread between repetitions of the same one', () => {
    const header = ['material', 'sample', ...CRITERIA.map(([id]) => id), 'notes'].join(',')
    const row = (label: string, v: number) => ['m1', label, ...CRITERIA.map(() => String(v)), ''].join(',')
    const key: KeyEntry[] = [
      { material: 'm1', label: 'Sample 1', condition: 'C', model: 'opus', replicate: 1, sampleKey: 'm1/C/opus/r1' },
      { material: 'm1', label: 'Sample 2', condition: 'C', model: 'opus', replicate: 2, sampleKey: 'm1/C/opus/r2' },
      { material: 'm1', label: 'Sample 3', condition: 'A', model: 'opus', replicate: 1, sampleKey: 'm1/A/opus/r1' },
    ]
    const { table, problems } = scoreRatings([header, row('Sample 1', 5), row('Sample 2', 3), row('Sample 3', 2)].join('\n'), key, new Map(), 'config')
    assert.deepEqual(problems, [])
    const c = table.find((r) => r.group === 'C · opus')!
    assert.equal(c.samples, 2)
    assert.equal(c.headline, 4)
    assert.equal(c.spread, 2)
    assert.equal(table.find((r) => r.group === 'A · opus')!.spread, null, 'one sample has no spread')
    assert.equal(table[0].group, 'C · opus')
  })
  test('a finished sample is reused even when part of it was cut off, but not when a call failed outright', async () => {
    const m = await syntheticMaterial()
    const sample = (status: 'ok' | 'truncated' | 'failed') => ({
      key: 'k', materialId: m.manifest.id, condition: 'A' as const, model: 'claude-sonnet-4-6', replicate: 1, plan: null, transcribedPages: [], problems: [], explanations: [],
      status: status === 'ok' ? ('complete' as const) : ('incomplete' as const),
      sections: [{ id: 's1', title: 'One', kind: 'concept', status, text: 'x' }],
    })
    assert.ok(isReusable(sample('ok')) && isReusable(sample('truncated')))
    assert.ok(!isReusable(sample('failed')))
  })
})

describe('the paid command line', () => {
  test('the experiment’s ceiling is USD 25, USD 24.50 of it usable, and can’t be raised from the command line', () => {
    assert.equal(EXPERIMENT_CEILING_USD, 25)
    assert.equal(SAFETY_MARGIN_USD, 0.5)
    assert.equal(new Ledger(join(tmp(), 'ledger.jsonl'), { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }, 'view').availableUsd, 24.5)
    for (const flag of ['budget', 'cap-usd', 'approved-above-25', 'ceiling'])
      assert.throws(() => paidPreflight({ [flag]: '30', 'confirm-paid': true }), /fixed at USD 25.00/)
    assert.throws(() => paidPreflight({}), /--confirm-paid/)
  })
  test('the providers’ limits are fixed too, each kept with a reserve, and together they make the usable ceiling', () => {
    assert.deepEqual(PROVIDER_LIMITS_USD, { anthropic: 18, openai: 7 })
    assert.equal(PROVIDER_RESERVE_USD, 0.25)
    assert.deepEqual(LIMITS.providerCapsUsd, { anthropic: 17.75, openai: 6.75 })
    assert.equal(LIMITS.providerCapsUsd.anthropic + LIMITS.providerCapsUsd.openai, EXPERIMENT_CEILING_USD - SAFETY_MARGIN_USD)
    for (const flag of ['anthropic-limit', 'openai-limit', 'provider-limits'])
      assert.throws(() => paidPreflight({ [flag]: '30', 'confirm-paid': true }), /can't be changed from the command line/)
  })
  test('the smoke test covers every model the benchmark may call, the three new ones included', async () => {
    const ledger = await smoke({}, { fetch: fakeProviders().fetch, ledgerFile: join(tmp(), 'ledger.jsonl'), keys: { anthropicKey: 'k', openaiKey: 'k' }, quiet: true })
    const passed = new Set(ledger.runEntries.filter((e) => e.status === 'ok').map((e) => e.model))
    assert.deepEqual([...passed].sort(), [...CANDIDATES].sort())
    assert.ok(['claude-haiku-5-5', 'gpt-6.1-terra', 'gpt-6-luna'].every((m) => passed.has(m)))
  })
  test('phase 1 holds Sonnet 5.5 fixed and adds Lyceo in production (A on Sonnet 4.6) as its baseline', () => {
    const o = phaseOptions({})
    assert.deepEqual([o.phase, o.models, o.production], ['conditions', [FIXED_MODEL], PRODUCTION_MODEL])
    assert.deepEqual(
      batchesOf(o).map((b) => b.map((c) => `${c.condition}/${c.model}`)),
      [['A/claude-sonnet-5-5', 'B/claude-sonnet-5-5', 'C/claude-sonnet-5-5', 'D/claude-sonnet-5-5'], ['A/claude-sonnet-4-6']],
    )
    validatePhase(o)
    assert.equal(phaseOptions({ production: 'none' }).production, undefined)
    assert.equal(phaseOptions({ model: 'claude-sonnet-4-6' }).production, undefined, 'A on the fixed model is already the production system')
    const models = phaseOptions({ phase: 'models', condition: 'D' })
    assert.deepEqual([models.models, models.production], [[...COMPARED], undefined])
    assert.throws(() => validatePhase({ ...models, production: 'claude-sonnet-4-6' }), /belongs to phase "conditions"/)
    assert.throws(() => validatePhase({ ...o, models: ['claude-sonnet-4-6'], production: 'claude-sonnet-4-6' }), /already the fixed model/)
  })
  test('each sample is checked by the other provider’s model at the same list price', () => {
    for (const m of ['claude-sonnet-4-6', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5']) assert.equal(verifierFor(m), 'gpt-6.2-sol')
    for (const m of ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']) assert.equal(verifierFor(m), 'claude-sonnet-5-5')
    assert.deepEqual(
      [MODELS['gpt-6.2-sol'].usdPerMTok.input, MODELS['gpt-6.2-sol'].usdPerMTok.output],
      [MODELS['claude-sonnet-5-5'].usdPerMTok.input, MODELS['claude-sonnet-5-5'].usdPerMTok.output],
    )
  })
  test('a paid run counts what earlier runs spent under the old ceiling, and refuses a ledger that lost it', async () => {
    const scratch = join(process.cwd(), 'bench', 'private', `.test-${process.pid}-${Date.now()}`)
    mkdirSync(scratch, { recursive: true })
    try {
      const material = await syntheticMaterial()
      const ledgerFile = join(scratch, 'ledger.jsonl')
      const runs = join(scratch, 'runs')
      const fake = fakeProviders()
      const go = () =>
        runExperiment({ mode: 'paid', phase: 'conditions', conditions: ['C'], models: ['claude-opus-5-5'], replicates: 1, materials: [material], outDir: runs, cacheDir: join(scratch, 'cache'), limits: { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }, keys: {}, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile })
      // An earlier paid run spent USD 19.40 under the USD 20 ceiling, and smoke tests USD 4 under USD 25: USD 1.10 is left.
      const earlier = '2026-11-24T20-00-00-000Z-paid-conditions'
      mkdirSync(join(runs, earlier), { recursive: true })
      writeFileSync(join(runs, earlier, 'calls.jsonl'), `${JSON.stringify({ callId: 'x', step: 'section', model: 'claude-sonnet-4-6', attempt: 1, status: 'ok', costUsd: 19.4, worstUsd: 19.5, latencyMs: 1, notes: [] })}\n`)
      const under20 = new Ledger(ledgerFile, { capUsd: 20, marginUsd: 0.5 }, earlier)
      under20.settle(under20.reserve({ callId: 'x', attempt: 1, model: 'claude-sonnet-4-6', step: 'section', worstUsd: 19.5 }), { status: 'ok', costUsd: 19.4 })
      const under25 = new Ledger(ledgerFile, { capUsd: EXPERIMENT_CEILING_USD, marginUsd: SAFETY_MARGIN_USD }, 'smoke')
      under25.settle(under25.reserve({ callId: 'y', attempt: 1, model: 'claude-sonnet-4-6', step: 'smoke', worstUsd: 4 }), { status: 'ok', costUsd: 4 })
      const run = await go()
      assert.equal(fake.calls.anthropic + fake.calls.openai, 0, 'no sample fits in USD 1.10, so nothing was sent')
      assert.match(run.skipped.join(), /didn't fit in the USD 1\.10 left/)
      assert.match(readFileSync(join(run.runDir, 'report.md'), 'utf8'), /all runs: USD 23\.4000 of the USD 25\.00 ceiling/)
      // Without the ledger, or with an older copy of it, the count would start again lower: refused before any call.
      const full = readFileSync(ledgerFile, 'utf8')
      rmSync(ledgerFile)
      await assert.rejects(go(), /is missing or empty, yet earlier paid runs recorded/)
      writeFileSync(ledgerFile, full.split('\n').filter((line) => !line.includes(earlier)).join('\n'))
      await assert.rejects(go(), /counts less than earlier paid runs recorded/)
      assert.equal(fake.calls.anthropic + fake.calls.openai, 0)
      assert.ok(!existsSync(`${ledgerFile}.lock`), 'and no lock was left behind')
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  })
  test('a paid run needs a passing smoke test of every model it calls, from the last week', async () => {
    const dir = tmp()
    const ledgerFile = join(dir, 'ledger.jsonl')
    const fake = fakeProviders()
    const keys = { anthropicKey: 'k', openaiKey: 'k' }
    assert.throws(() => assertSmokeTested(['claude-sonnet-4-6'], ledgerFile), /smoke --confirm-paid/)
    const ledger = await smoke({ models: 'claude-sonnet-4-6,gpt-6.2-sol' }, { fetch: fake.fetch, ledgerFile, keys, quiet: true })
    assert.ok(ledger.runSpentUsd > 0 && ledger.runSpentUsd < 0.01)
    assertSmokeTested(['claude-sonnet-4-6', 'gpt-6.2-sol'], ledgerFile)
    assert.throws(() => assertSmokeTested(['claude-sonnet-4-6', 'claude-opus-5-5'], ledgerFile), /claude-opus-5-5/)
    // A smoke test from more than a week ago no longer counts.
    const old = new Date(Date.now() - 8 * 86_400_000).toISOString()
    for (const kind of ['plain', 'structured'])
      appendFileSync(ledgerFile, `${JSON.stringify({ at: old, run: 'old', rid: `old#${kind}`, callId: `smoke/claude-opus-5-5/${kind}`, model: 'claude-opus-5-5', step: 'smoke', attempt: 1, status: 'ok', worstUsd: 0.001, costUsd: 0.0001, chargedUsd: 0.0001 })}\n`)
    assert.throws(() => assertSmokeTested(['claude-opus-5-5'], ledgerFile), /claude-opus-5-5/)
  })
  test('a smoke test fails when a structured answer can’t be read', async () => {
    const real = fakeProviders()
    const garbled: typeof fetch = async (input, init) => {
      const res = await real.fetch(input, init)
      const body = (await res.json()) as { content?: { type: string; input?: unknown; text?: string }[] }
      // Whether the answer came as a JSON tool call or as JSON text, it no longer fits the schema.
      for (const c of body.content ?? []) {
        if (c.type === 'tool_use') c.input = { answer: 'maybe' }
        if (c.type === 'text' && c.text?.startsWith('{')) c.text = '{"answer":"maybe"}'
      }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    await assert.rejects(
      smoke({ models: 'claude-sonnet-4-6' }, { fetch: garbled, ledgerFile: join(tmp(), 'ledger.jsonl'), keys: { anthropicKey: 'k' }, quiet: true }),
      /smoke test failed: claude-sonnet-4-6 structured/,
    )
  })
})

describe('reusing a sample only when its inputs are the same', () => {
  const material = syntheticMaterial()
  const inputs = async (change: (m: Awaited<typeof material>) => Awaited<typeof material> = (m) => m, over: Partial<Parameters<typeof sampleInputs>[0]> = {}) => {
    const m = change(structuredClone(await material))
    return sampleInputs({ material: m, condition: 'C', model: 'claude-sonnet-4-6', pages: m.pages, transcribeModel: 'claude-sonnet-4-6', maxTranscribedPages: 40, ...over })
  }
  const changed = async (...args: Parameters<typeof inputs>) => changedInputs(await inputs(), await inputs(...args))
  test('the same inputs match', async () => {
    assert.deepEqual(await changed(), [])
  })
  test('each input, changed alone, is named as the reason', async () => {
    assert.deepEqual(await changed((m) => ({ ...m, pdf: new Uint8Array([...m.pdf, 0x25, 0x25]) })), [PART_LABELS.pdf])
    assert.deepEqual(await changed((m) => ({ ...m, manifest: { ...m.manifest, title: `${m.manifest.title}, revised` } })), [PART_LABELS.manifest])
    assert.deepEqual(await changed((m) => ({ ...m, manifest: { ...m.manifest, skills: m.manifest.skills.map((k) => ({ ...k, pages: [1] })) } })), [PART_LABELS.manifest])
    assert.deepEqual(await changed((m) => ({ ...m, manifest: { ...m.manifest, student: { ...m.manifest.student, learningStyle: 'visual' } } })), [PART_LABELS.student])
    assert.deepEqual(await changed((m) => ({ ...m, manifest: { ...m.manifest, mistakes: m.manifest.mistakes.map((c, i) => (i ? c : { ...c, answer: '2' })) } })), [PART_LABELS.mistakes])
    assert.deepEqual(await changed(undefined, { model: 'claude-opus-5-5' }), [PART_LABELS.model])
    assert.deepEqual(await changed(undefined, { condition: 'B' }), [PART_LABELS.teaching])
    const m = await material
    assert.deepEqual(await changed(undefined, { pages: m.pages.map((p) => (p.n === 2 ? { ...p, text: 'Transcribed: $M_X(t) = E[e^{tX}]$' } : p)) }), [PART_LABELS.extraction])
  })
  test('a change to a condition’s prompts or to how a model is called is caught', async () => {
    const before = await inputs()
    const original = CONDITIONS.C.section
    CONDITIONS.C.section = (...args) => {
      const req = original(...args)
      return { ...req, system: `${req.system}\n- One more rule.` }
    }
    forgetTeachingFingerprints()
    try {
      assert.deepEqual(changedInputs(before, await inputs()), [PART_LABELS.teaching])
    } finally {
      CONDITIONS.C.section = original
      forgetTeachingFingerprints()
    }
    const price = MODELS['claude-sonnet-4-6']
    MODELS['claude-sonnet-4-6'] = { ...price, reasoning: true } // it would now be sent with room to reason
    try {
      assert.deepEqual(changedInputs(before, await inputs()), [PART_LABELS.model])
    } finally {
      MODELS['claude-sonnet-4-6'] = price
    }
    assert.deepEqual(changedInputs(before, await inputs()), [])
  })
  test('transcription settings matter only to D; the required facts to none', async () => {
    assert.deepEqual(await changed(undefined, { transcribeModel: 'claude-opus-5-5', maxTranscribedPages: 10 }), [], 'C reads no page images')
    const d = (over: Partial<Parameters<typeof sampleInputs>[0]>) => inputs(undefined, { condition: 'D', ...over })
    assert.deepEqual(changedInputs(await d({}), await d({ transcribeModel: 'claude-opus-5-5' })), [PART_LABELS.extraction])
    assert.deepEqual(changedInputs(await d({}), await d({ maxTranscribedPages: 10 })), [PART_LABELS.extraction])
    assert.deepEqual(await changed((m) => ({ ...m, manifest: { ...m.manifest, facts: [] } })), [], 'facts only feed the free checks')
    assert.deepEqual(await changed((m) => ({ ...m, manifest: { ...m.manifest, reviewNotes: ['Slide 2 simplifies.'] } })), [], 'notes are for the reviewer only')
    assert.deepEqual(changedInputs(undefined, await inputs()), ['the sample predates input fingerprints'])
  })
  test('a run refuses an earlier sample whose inputs changed, writes it again, and says why', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const m = await material
    const common = { mode: 'dry' as const, outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15 }, replicates: 1, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl') }
    const first = await runExperiment({ ...common, phase: 'conditions', conditions: ['C'], models: ['claude-sonnet-4-6'], materials: [m] })
    const key = 'synthetic-mgf/C/claude-sonnet-4-6/r1'
    const changedMaterial = { ...m, manifest: manifestSchema.parse({ ...m.manifest, student: { ...m.manifest.student, learningStyle: 'visual' } }) }
    const preview = await previewReuse({ reuseDirs: [first.runDir], materials: [changedMaterial], cells: [{ condition: 'C', model: 'claude-sonnet-4-6', replicate: 1 }], transcribeModel: 'claude-sonnet-4-6', maxTranscribedPages: 40, verifier: 'auto', cacheDir: join(dir, 'cache') })
    assert.equal(preview.decisions.size, 0)
    assert.match(preview.refused.join(), /simulated student profile changed/)
    const second = await runExperiment({ ...common, phase: 'models', conditions: ['C'], models: ['claude-sonnet-4-6'], materials: [changedMaterial], reuseDirs: [first.runDir] })
    assert.ok(second.records.some((r) => r.callId === `${key}/outline`), 'written again')
    assert.match(second.notReused.join(), /simulated student profile changed/)
    assert.match(readFileSync(join(second.runDir, 'report.md'), 'utf8'), /Not reused because their inputs changed/)
    // Unchanged, it is reused, and so is its check.
    const third = await runExperiment({ ...common, phase: 'models', conditions: ['C'], models: ['claude-sonnet-4-6'], materials: [m], reuseDirs: [first.runDir] })
    assert.equal(third.records.length, 0)
  })
  test('the reviewer’s notes about the lecture appear on its review page, and nowhere a model sees', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const sent: string[] = []
    const spy: typeof fetch = async (input, init) => {
      sent.push(String(init?.body ?? ''))
      return fake.fetch(input, init)
    }
    const m = await material
    const noted = { ...m, manifest: { ...m.manifest, reviewNotes: ['Slide 2 writes the MGF without its domain of t.'] } }
    const run = await runExperiment({ mode: 'dry', phase: 'conditions', conditions: ['C'], models: ['claude-sonnet-4-6'], replicates: 1, materials: [noted], outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 5 }, keys: {}, fetch: spy, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl') })
    assert.match(readFileSync(join(run.runDir, 'review', m.manifest.id, 'index.html'), 'utf8'), /without its domain of t/)
    assert.ok(sent.length > 0 && sent.every((b) => !b.includes('without its domain of t')))
  })
  test('when only the check changed, the sample is reused and checked again', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const m = await material
    const common = { mode: 'dry' as const, outDir: dir, cacheDir: join(dir, 'cache'), limits: { capUsd: 15 }, replicates: 1, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', ledgerFile: join(dir, 'ledger.jsonl'), materials: [m] }
    const first = await runExperiment({ ...common, phase: 'conditions', conditions: ['C'], models: ['claude-sonnet-4-6'], verifier: 'auto' })
    const preview = await previewReuse({ reuseDirs: [first.runDir], materials: [m], cells: [{ condition: 'C', model: 'claude-sonnet-4-6', replicate: 1 }], transcribeModel: 'claude-sonnet-4-6', maxTranscribedPages: 40, verifier: 'claude-opus-5-5', cacheDir: join(dir, 'cache') })
    assert.equal(preview.decisions.get('synthetic-mgf/C/claude-sonnet-4-6/r1'), 'recheck')
    const again = await runExperiment({ ...common, phase: 'models', conditions: ['C'], models: ['claude-sonnet-4-6'], verifier: 'claude-opus-5-5', reuseDirs: [first.runDir] })
    assert.deepEqual(again.records.map((r) => `${r.step} ${r.model}`), ['verify claude-opus-5-5'])
  })
  test('a paid run never reuses samples from a dry run', async () => {
    const scratch = join(process.cwd(), 'bench', 'private', `.test-${process.pid}-${Date.now()}`)
    mkdirSync(scratch, { recursive: true })
    try {
      const fake = fakeProviders()
      const m = await material
      const dryDir = tmp()
      const dry = await runExperiment({ mode: 'dry', phase: 'conditions', conditions: ['A'], models: ['claude-sonnet-4-6'], replicates: 1, materials: [m], outDir: dryDir, cacheDir: join(dryDir, 'cache'), limits: { capUsd: 15 }, keys: {}, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'none', ledgerFile: join(dryDir, 'ledger.jsonl') })
      const sent = fake.calls.anthropic
      await assert.rejects(
        runExperiment({ mode: 'paid', phase: 'models', conditions: ['A'], models: ['claude-sonnet-4-6'], replicates: 1, materials: [m], outDir: join(scratch, 'runs'), cacheDir: join(scratch, 'cache'), limits: { capUsd: 1 }, keys: {}, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'none', ledgerFile: join(scratch, 'ledger.jsonl'), reuseDirs: [dry.runDir] }),
        /a paid run reuses only paid samples/,
      )
      assert.equal(fake.calls.anthropic, sent, 'nothing was sent for the paid run')
      assert.ok(!existsSync(join(scratch, 'ledger.jsonl.lock')), 'and it left no lock behind')
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  })
})

describe('private paths', () => {
  const repo = process.cwd()
  const refuse = (p: string, allowTemp = false) => assert.throws(() => privatePath(p, { what: 'Output', allowTemp }), PrivatePathError, p)
  test('anything in the repository outside bench/private is refused, even if git ignores it', () => {
    refuse(repo)
    refuse(join(repo, 'bench', 'teach', 'out'))
    refuse(join(repo, 'public', 'bench'))
    refuse(join(repo, 'app', 'out'))
    refuse(join(repo, '.next', 'bench'), true)
    refuse(join(repo, 'node_modules', '.cache', 'bench'), true)
    refuse(join(repo, 'bench', 'private', '..', 'teach', 'out'), true)
    refuse('bench/private/../../public/x', true)
  })
  test('outside the repository, only the temporary directory, and only when allowed', () => {
    refuse('/var/lib/lyceo-bench', true)
    refuse(join(tmp(), 'out'))
    assert.ok(privatePath(join(tmp(), 'out'), { what: 'Output', allowTemp: true }))
    refuse(tmpdir(), true)
    assert.ok(privatePath(join(repo, 'bench', 'private', 'runs'), { what: 'Output' }).endsWith(join('bench', 'private', 'runs')))
  })
  test('a symlink can’t lead out of bench/private, or from the temporary directory into the repository', () => {
    const link = join(repo, 'bench', 'private', `.test-link-${process.pid}-${Date.now()}`)
    mkdirSync(join(repo, 'bench', 'private'), { recursive: true })
    symlinkSync(join(repo, 'bench', 'teach'), link)
    try {
      refuse(join(link, 'out'), true)
    } finally {
      rmSync(link)
    }
    const tempLink = join(tmp(), 'into-repo')
    symlinkSync(join(repo, 'public'), tempLink)
    refuse(join(tempLink, 'out'), true)
  })
  test('bench/private must really be ignored by git, with nothing tracked in it', () => {
    const fresh = mkdtempSync(join(tmpdir(), 'bench-repo-'))
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: fresh, stdio: 'pipe' })
    git('init', '-q')
    writeFileSync(join(fresh, '.gitignore'), 'bench/private/*.pdf\n')
    assert.throws(() => privatePath(join(fresh, 'bench', 'private', 'runs'), { what: 'Output', root: fresh }), /does not ignore/)
    writeFileSync(join(fresh, '.gitignore'), 'bench/private/\n')
    mkdirSync(join(fresh, 'bench', 'private'), { recursive: true })
    writeFileSync(join(fresh, 'bench', 'private', 'leaked.txt'), 'x')
    git('add', '-f', 'bench/private/leaked.txt')
    assert.throws(() => privatePath(join(fresh, 'bench', 'private', 'runs'), { what: 'Output', root: fresh }), /holds files git tracks/)
    git('rm', '-q', '--cached', 'bench/private/leaked.txt')
    assert.ok(privatePath(join(fresh, 'bench', 'private', 'runs'), { what: 'Output', root: fresh }))
  })
  test('real lecture material is loaded only from bench/private, from a folder named after it', async () => {
    const m = await syntheticMaterial()
    const folder = join(tmp(), m.manifest.id)
    mkdirSync(folder)
    writeFileSync(join(folder, 'synthetic.pdf'), m.pdf)
    writeFileSync(join(folder, 'material.json'), JSON.stringify({ ...m.manifest, source: 'authorized-private' }))
    await assert.rejects(loadMaterial(folder), PrivatePathError)
    writeFileSync(join(folder, 'material.json'), JSON.stringify(m.manifest))
    assert.equal((await loadMaterial(folder)).manifest.id, m.manifest.id, 'synthetic material may live anywhere')
    const misnamed = join(tmp(), 'other-name')
    mkdirSync(misnamed)
    writeFileSync(join(misnamed, 'synthetic.pdf'), m.pdf)
    writeFileSync(join(misnamed, 'material.json'), JSON.stringify(m.manifest))
    await assert.rejects(loadMaterial(misnamed), /folder name must be the material’s id|folder name must be the material's id/)
  })
  test('runs and the dry command refuse output paths that aren’t private', async () => {
    const m = await syntheticMaterial()
    const real = { ...m, manifest: { ...m.manifest, source: 'authorized-private' as const } }
    const fake = fakeProviders()
    const out = tmp()
    await assert.rejects(
      runExperiment({ mode: 'dry', phase: 'conditions', conditions: ['A'], models: ['claude-sonnet-4-6'], replicates: 1, materials: [real], outDir: out, cacheDir: join(out, 'cache'), limits: { capUsd: 5 }, keys: {}, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'none', ledgerFile: join(out, 'ledger.jsonl') }),
      PrivatePathError,
      'a dry run on real material writes only under bench/private',
    )
    await assert.rejects(
      runExperiment({ mode: 'dry', phase: 'conditions', conditions: ['A'], models: ['claude-sonnet-4-6'], replicates: 1, materials: [m], outDir: join(process.cwd(), 'public', 'bench'), cacheDir: join(out, 'cache'), limits: { capUsd: 5 }, keys: {}, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'none', ledgerFile: join(out, 'ledger.jsonl') }),
      PrivatePathError,
    )
    assert.equal(fake.calls.anthropic, 0)
    for (const bad of ['bench/teach/out', 'public/bench-dry', '.next/bench', '.'])
      await assert.rejects(runCommand(['dry', '--out', bad]), PrivatePathError, bad)
    assert.ok(!existsSync(join(process.cwd(), 'bench', 'teach', 'out')) && !existsSync(join(process.cwd(), 'public', 'bench-dry')))
    await assert.rejects(runCommand(['score', '--run', 'bench/teach']), PrivatePathError)
    await assert.rejects(runCommand(['ledger', '--file', 'package.json']), PrivatePathError)
  })
})

describe('privacy', () => {
  test('benchmark materials and outputs are ignored by git and none are tracked', () => {
    assert.match(readFileSync('.gitignore', 'utf8'), /^bench\/private\/$/m)
    execFileSync('git', ['check-ignore', '-q', 'bench/private/materials/x/lecture.pdf'])
    assert.equal(execFileSync('git', ['ls-files', 'bench/private'], { encoding: 'utf8' }).trim(), '')
  })
})
