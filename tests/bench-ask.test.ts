import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CASES } from '../bench/ask/fixtures'
import { CONFIGS, escalationAccuracy, ratingSheet, requestFor, runCase, score } from '../bench/ask/harness'
import { fakeProviders } from '../bench/teach/fake'
import { Ledger } from '../bench/teach/ledger'
import { modelClients, type CallRecord } from '../bench/teach/models'

// The Ask Lyceo benchmark's harness, offline: its requests are the app's own, its scores catch a wrong answer, its
// routing matches the escalation rules, and a failed answer is rewritten on the stronger model, all with fake
// providers and a throwaway ledger.

const byId = (id: string) => CASES.find((c) => c.id === id)!

describe('the Ask Lyceo benchmark', () => {
  test('requests are built by the app’s context builder, with the passage and the lesson around it', () => {
    const { req } = requestFor(byId('selection-row'))
    assert.match(req.system, /You are "Ask Lyceo"/)
    assert.match(req.messages[0].content, /The passage they selected, with the teaching around it/)
    assert.match(req.messages.at(-1)!.content, /^About this passage: "Each is positive/)
  })

  test('the deterministic scores catch a wrong claim and credit a right answer', () => {
    const c = byId('misconception-symmetric')
    assert.equal(score(c, 'Yes, the attention matrix is symmetric.').correct, 0)
    assert.equal(score(c, 'No: it is not symmetric. Each row sums to one for its own query.').correctsMisconception, 1)
    assert.equal(score(byId('not-in-source'), 'Your lecture doesn’t cover FlashAttention.').faithful, 1, 'curly apostrophes count')
    assert.equal(score(byId('not-in-source'), "Your lecture doesn't cover FlashAttention.").faithful, 1)
  })

  test('the escalation rules on the fixtures', () => {
    const r = escalationAccuracy()
    assert.deepEqual(r.counts.fn, 0, 'no question that needs the stronger model is missed')
    assert.ok(r.accuracy >= 0.9)
  })

  test('a routed answer that fails its check is rewritten on the stronger model; a blind sheet hides who wrote what', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lyceo-ask-test-'))
    const ledger = new Ledger(join(dir, 'ledger.jsonl'), { capUsd: 1 }, 'test')
    let n = 0
    const fake = fakeProviders((system) => {
      if (!system.includes('You are "Ask Lyceo"')) return null
      n++
      return { text: n === 1 ? 'It is $\\frac{1}{$.' : 'A query is compared with every key through a dot product.' }
    })
    const records: CallRecord[] = []
    const ctx = { ledger, modelFor: modelClients({ anthropicKey: 'x', openaiKey: 'x', fetch: fake.fetch }), record: (r: CallRecord) => records.push(r), sleep: async () => {} }
    const routed = CONFIGS.find((c) => c.id === 'routed')!
    const r = await runCase(byId('def-query'), routed, ctx, 'test')
    assert.deepEqual(records.map((x) => x.model), ['gpt-6-luna', 'gpt-6.2-sol'])
    assert.equal(r.model, 'gpt-6.2-sol')
    assert.equal(r.escalated, true)
    assert.equal(r.correct, 1)
    assert.ok(r.costUsd > 0)
    const sheet = ratingSheet([r], 'test')
    assert.doesNotMatch(sheet.sheet, /gpt-6|routed/)
    assert.match(sheet.key, /routed,gpt-6.2-sol/)
  })
})
