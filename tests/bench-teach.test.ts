import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { explanationRequest, outlineRequest, sectionRequest, studentNotesText } from '../app/lib/server/prompts'
import { assertSmokeTested, EXPERIMENT_CEILING_USD, paidPreflight, SAFETY_MARGIN_USD, smoke } from '../bench/teach/cli'
import { formulaErrors, citedPages, sampleChecks, verifierFor } from '../bench/teach/checks'
import { B_LIMITS, CONDITIONS, digestOf, replaceOnce, skillContext, type Plan } from '../bench/teach/conditions'
import { fakeProviders } from '../bench/teach/fake'
import { BudgetExceededError, Ledger, LedgerError, ledgerSummary } from '../bench/teach/ledger'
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
import { estimateRun, EXPECTED_SECTIONS, MAX_SECTIONS, sampleCeiling } from '../bench/teach/plan'
import { CRITERIA, parseCsv, readKey, scoreRatings, type KeyEntry } from '../bench/teach/review'
import { batchesOf, isReusable, runExperiment, validatePhase } from '../bench/teach/runner'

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
    for (const model of ['claude-sonnet-4-6', 'claude-sonnet-5-5', 'claude-opus-5-5', 'gpt-6.2-sol']) {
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
    assert.equal(outputRoom('claude-opus-5-5', 2000), 2000)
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
    assert.doesNotMatch(html, /claude-|gpt-|Lyceo today|deep teaching|condition [ABCD]\b/i)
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
    const bound = sampleCeiling({ material, pages: material.pages, cell: base.cells[0], verifier: 'gpt-6.2-sol' })
    assert.ok(Math.abs(cached.largestStartUsd - bound.totalUsd(EXPECTED_SECTIONS)) < 1e-9)
    assert.ok(Math.abs(cached.ceilingUsd - bound.totalUsd(MAX_SECTIONS)) < 1e-9)
    assert.ok(Math.abs(cached.suggestedRunBudgetUsd - (cached.expectedUsd + cached.largestStartUsd)) < 1e-9)
    assert.ok(cached.expectedUsd < cached.largestStartUsd, 'a ceiling is far above what a sample is expected to cost')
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
  test('the experiment’s ceiling is USD 20, kept with a margin, and can’t be raised from the command line', () => {
    assert.equal(EXPERIMENT_CEILING_USD, 20)
    assert.equal(SAFETY_MARGIN_USD, 0.5)
    for (const flag of ['budget', 'cap-usd', 'approved-above-20', 'ceiling'])
      assert.throws(() => paidPreflight({ [flag]: '25', 'confirm-paid': true }), /fixed at USD 20.00/)
    assert.throws(() => paidPreflight({}), /--confirm-paid/)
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

describe('privacy', () => {
  test('benchmark materials and outputs are ignored by git and none are tracked', () => {
    assert.match(readFileSync('.gitignore', 'utf8'), /^bench\/private\/$/m)
    execFileSync('git', ['check-ignore', '-q', 'bench/private/materials/x/lecture.pdf'])
    assert.equal(execFileSync('git', ['ls-files', 'bench/private'], { encoding: 'utf8' }).trim(), '')
  })
})
