import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { explanationRequest, outlineRequest, sectionRequest, studentNotesText } from '../app/lib/server/prompts'
import { formulaErrors, citedPages, sampleChecks } from '../bench/teach/checks'
import { B_LIMITS, CONDITIONS, digestOf, replaceOnce, skillContext, type Plan } from '../bench/teach/conditions'
import { fakeProviders } from '../bench/teach/fake'
import { BudgetExceededError, Ledger } from '../bench/teach/ledger'
import { lessonInput, mistakeCases, syntheticMaterial } from '../bench/teach/materials'
import { callModel, modelClients, StopRunError, type CallRecord } from '../bench/teach/models'
import { lyceoPages, pageRisks, renderPage, syntheticPdf } from '../bench/teach/pdf'
import {
  anthropicCost,
  assertPricingFresh,
  expectedUsd,
  openaiCost,
  priceOf,
  StalePricingError,
  UnknownModelError,
  UnmeasuredUsageError,
  worstCaseUsd,
} from '../bench/teach/pricing'
import { parseCsv, readKey, scoreRatings } from '../bench/teach/review'
import { runExperiment, validatePhase } from '../bench/teach/runner'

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
  test('refuses a call that could pass the cap, and keeps counting across runs', () => {
    const file = join(tmp(), 'ledger.jsonl')
    const one = new Ledger(file, 1, 'run-1')
    const r = one.reserve({ callId: 'a', attempt: 1, model: 'm', step: 'section', worstUsd: 0.6 })
    assert.throws(() => one.reserve({ callId: 'b', attempt: 1, model: 'm', step: 'section', worstUsd: 0.5 }), BudgetExceededError)
    one.settle(r, { status: 'ok', costUsd: 0.2 })
    const two = new Ledger(file, 1, 'run-2')
    assert.ok(Math.abs(two.spentUsd - 0.2) < 1e-12)
    const u = two.reserve({ callId: 'c', attempt: 1, model: 'm', step: 'section', worstUsd: 0.3 })
    two.settle(u, { status: 'unmeasured', costUsd: null })
    assert.ok(Math.abs(two.spentUsd - 0.5) < 1e-12, 'an unmeasured call is charged at its worst case')
    assert.equal(two.runEntries.length, 1)
  })
})

describe('a model call with its accounting', () => {
  const material = syntheticMaterial()
  async function setup(fetcher?: typeof fetch) {
    const fake = fakeProviders()
    const records: CallRecord[] = []
    const ledger = new Ledger(join(tmp(), 'ledger.jsonl'), 5, 'test')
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
    assert.ok(Math.abs(ledger.spentUsd - worstCaseUsd('claude-sonnet-4-6', { promptChars: req.system.length + req.prompt.length, images: 0, maxOutputTokens: req.maxOutputTokens })) < 1e-9)
  })
  test('a call that could pass the cap is never sent', async () => {
    let sent = 0
    const { ctx } = await setup((async () => {
      sent++
      throw new Error('should not be called')
    }) as typeof fetch)
    const tiny = new Ledger(join(tmp(), 'l.jsonl'), 0.0001, 't')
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
      key: 'k', materialId: m.manifest.id, condition: 'A' as const, model: 'claude-sonnet-4-6', status: 'complete' as const, plan: null, transcribedPages: [], problems: [],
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
  test('phases keep one thing fixed', () => {
    assert.throws(() => validatePhase({ phase: 'conditions', conditions: ['A', 'B'], models: ['claude-sonnet-4-6', 'gpt-6.2-sol'], transcribeModel: 'claude-sonnet-4-6', verifier: 'auto' }), /exactly one model/)
    assert.throws(() => validatePhase({ phase: 'models', conditions: ['C', 'D'], models: ['claude-sonnet-4-6'], transcribeModel: 'claude-sonnet-4-6', verifier: 'auto' }), /exactly one condition/)
  })
  test('produces blind samples, a separate key, reports, and reuses page transcriptions', async () => {
    const dir = tmp()
    const fake = fakeProviders()
    const materials = [await syntheticMaterial()]
    const common = { mode: 'dry' as const, materials, outDir: dir, cacheDir: join(dir, 'cache'), capUsd: 15, keys: { anthropicKey: 'k', openaiKey: 'k' }, fetch: fake.fetch, maxTranscribedPages: 40, transcribeModel: 'claude-sonnet-4-6', verifier: 'auto', ledgerFile: join(dir, 'ledger.jsonl') }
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
    assert.match(readFileSync(join(one.runDir, 'report.md'), 'utf8'), /\| synthetic-mgf \| D \| claude-sonnet-4-6 \|/)
    const transcriptions = one.records.filter((r) => r.step === 'transcribe').length
    assert.ok(transcriptions > 0)
    const two = await runExperiment({ ...common, phase: 'models', conditions: ['D'], models: ['claude-sonnet-4-6', 'claude-opus-5-5', 'gpt-6.2-sol'], reuseDir: one.runDir })
    assert.equal(two.records.filter((r) => r.step === 'transcribe').length, 0, 'the transcriptions were reused, not paid again')
    assert.equal(two.samples.length, 3)
    assert.ok(!two.records.some((r) => r.callId.startsWith('synthetic-mgf/D/claude-sonnet-4-6/')), 'phase one’s sample of the fixed model was reused')
    assert.ok(!two.records.some((r) => r.callId === 'verify/synthetic-mgf/D/claude-sonnet-4-6'), 'and so was its check')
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
})

describe('privacy', () => {
  test('benchmark materials and outputs are ignored by git and none are tracked', () => {
    assert.match(readFileSync('.gitignore', 'utf8'), /^bench\/private\/$/m)
    execFileSync('git', ['check-ignore', '-q', 'bench/private/materials/x/lecture.pdf'])
    assert.equal(execFileSync('git', ['ls-files', 'bench/private'], { encoding: 'utf8' }).trim(), '')
  })
})
