import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { fakeModels, memoryDb } from './helpers/fakes'
import { route, skillMapEscalation } from '../app/lib/server/model-routing'
import { checkSkillMap, pageRanges, substantivePages } from '../app/lib/skill-map-checks'
import { verifyIdeas, type ProposedIdea } from '../app/lib/skill-map'

// Skill mapping on GPT-6 Luna under v2: its routing (and that nothing falls back to Sonnet unless asked), the
// deterministic checks of a proposed map, the bounded retry and optional Terra escalation, provider failures, and that
// what it produces goes through the same verification and storage as before. Fake providers, no network.

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const ENV = ['LYCEO_AI_ROUTING', 'LYCEO_AI_FALLBACK', 'LYCEO_MODEL_SKILL_MAP', 'LYCEO_MODEL_SKILL_MAP_ESCALATION']
const realFetch = globalThis.fetch
beforeEach(() => ENV.forEach((k) => delete process.env[k]))
afterEach(() => {
  globalThis.fetch = realFetch
  ENV.forEach((k) => delete process.env[k])
})

const sentence = (topic: string, n: number) =>
  Array.from({ length: n }, (_, i) => `The lecture explains ${topic} in step ${i + 1} with a careful argument and an example for students.`).join(' ')
const PAGES = [
  { n: 1, text: 'SHAP at Scale. Responsible AI, lecture 9.' },
  { n: 2, text: `Shapley values assign each feature a fair share of the prediction. ${sentence('Shapley values', 6)}` },
  { n: 3, text: `Marginal contributions are averaged over all coalitions of features. ${sentence('marginal contributions', 6)}` },
  { n: 4, text: `Sampling coalition orderings approximates the exact value at a fraction of the cost. ${sentence('sampling orderings', 6)}` },
  { n: 5, text: `Reference inputs stand in for the features that are left out of a coalition. ${sentence('reference inputs', 6)}` },
  { n: 6, text: 'References. Lundberg and Lee, 2017.' },
]
const good: ProposedIdea[] = [
  { name: 'Shapley values', objective: 'Explain what a Shapley value measures for one prediction', facets: ['conceptual'], pages: [2, 3], quote: 'Shapley values assign each feature a fair share of the prediction', sameAsExistingId: null },
  { name: 'Sampling coalition orderings', objective: 'Estimate Shapley values by sampling orderings', facets: ['procedural'], pages: [4], quote: 'Sampling coalition orderings approximates the exact value at a fraction of the cost', sameAsExistingId: null },
  { name: 'Reference inputs', objective: 'Choose reference inputs for features left out', facets: ['application'], pages: [5], quote: '', sameAsExistingId: 7 },
]
const EXISTING = [{ id: 7, name: 'Baselines for attributions', objective: null }]

describe('routing for skill mapping', () => {
  test('today’s Sonnet in legacy; GPT-6 Luna under v2; Terra only when configured', () => {
    assert.equal(route('skill-map', {}).model, 'claude-sonnet-4-6')
    const v2 = { LYCEO_AI_ROUTING: 'v2' }
    assert.equal(route('skill-map', v2).model, 'gpt-6-luna')
    assert.equal(skillMapEscalation(v2), null, 'no escalation unless configured')
    assert.equal(skillMapEscalation({ ...v2, LYCEO_MODEL_SKILL_MAP_ESCALATION: 'gpt-6.1-terra' })?.model, 'gpt-6.1-terra')
    assert.equal(skillMapEscalation({ LYCEO_MODEL_SKILL_MAP_ESCALATION: 'gpt-6.1-terra' }), null, 'v2 only')
    assert.throws(() => skillMapEscalation({ ...v2, LYCEO_MODEL_SKILL_MAP_ESCALATION: 'gpt-9' }), /Unknown model/)
  })

  test('skill mapping never falls back to Sonnet unless LYCEO_AI_FALLBACK=legacy says so', () => {
    const v2 = { LYCEO_AI_ROUTING: 'v2' }
    assert.equal(route('skill-map', v2).fallback, null, 'unset: no fallback for mapping')
    assert.equal(route('skill-map', { ...v2, LYCEO_AI_FALLBACK: 'none' }).fallback, null)
    assert.equal(route('skill-map', { ...v2, LYCEO_AI_FALLBACK: 'legacy' }).fallback, 'claude-sonnet-4-6')
    // The other routed tasks keep the fallback they had.
    assert.equal(route('ask', v2).fallback, 'claude-sonnet-4-6')
    assert.equal(route('ask', { ...v2, LYCEO_AI_FALLBACK: 'none' }).fallback, null)
    assert.throws(() => route('ask', { ...v2, LYCEO_AI_FALLBACK: 'sometimes' }), /must be unset, "none" or "legacy"/)
  })
})

describe('checking a proposed map', () => {
  test('a grounded map passes', () => {
    const r = checkSkillMap(good, PAGES, EXISTING)
    assert.deepEqual(r.errors, [])
    assert.equal(r.kept, 3)
    assert.deepEqual(substantivePages(PAGES), [2, 3, 4, 5], 'title and references pages aren’t content')
  })

  test('fabricated pages, quotes and skill ids, missing objectives and pages are caught', () => {
    const bad: ProposedIdea[] = [
      { ...good[0], pages: [2, 41] },
      { ...good[1], quote: 'Sampling is always exact and free of any approximation error' },
      { ...good[2], sameAsExistingId: 99, objective: '' },
      { name: 'Fairness axioms', objective: 'State the four fairness axioms', facets: [], pages: [], quote: '', sameAsExistingId: null },
    ]
    const codes = checkSkillMap(bad, PAGES, EXISTING).errors.map((e) => e.code)
    for (const code of ['fabricated-page', 'fabricated-quote', 'unknown-skill', 'no-objective', 'no-pages']) assert.ok(codes.includes(code), code)
  })

  test('nothing is dropped silently: more than ten ideas, or pages of teaching no idea covers, are reported', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...good[0], name: `Idea ${i}` }))
    assert.ok(checkSkillMap(many, PAGES, EXISTING).errors.some((e) => e.code === 'too-many'))
    const long = Array.from({ length: 12 }, (_, i) => ({ n: i + 1, text: `${['Topic A', 'Topic B', 'Topic C'][i % 3]} matters. ${sentence(`topic ${i}`, 6)}` }))
    const narrow: ProposedIdea[] = [{ ...good[0], pages: [1], quote: '' }, { ...good[1], pages: [2], quote: '' }, { ...good[2], pages: [3], quote: '', sameAsExistingId: null }]
    const r = checkSkillMap(narrow, long, [])
    const uncovered = r.errors.find((e) => e.code === 'uncovered')
    assert.ok(uncovered && /Pages 5-12/.test(uncovered.message), JSON.stringify(r.errors))
    assert.equal(pageRanges([3, 4, 5, 9]), '3-5, 9')
  })

  test('what passes still goes through verifyIdeas: unverified ideas are inferred, existing skills joined', () => {
    const ideas = verifyIdeas(good, PAGES, EXISTING)
    assert.deepEqual(ideas.map((i) => [i.name, i.origin, i.existingSkillId]), [
      ['Shapley values', 'extracted', null],
      ['Sampling coalition orderings', 'extracted', null],
      ['Reference inputs', 'inferred', 7],
    ])
  })
})

describe('mapping with GPT-6 Luna', () => {
  const opts = { title: 'SHAP at Scale', courseName: 'CS 375', pages: PAGES, existing: EXISTING, graded: false, userId: '00000000-0000-4000-8000-000000000001' }
  const reply = (ideas: ProposedIdea[]) => ({ text: JSON.stringify({ ideas }) })
  async function usage<T>(run: () => Promise<T>) {
    const { onUsage } = await import('../app/lib/server/usage')
    const records: { task: string; model: string; ok: boolean; costUsd: number | null; escalatedFrom?: string; fallbackFrom?: string }[] = []
    const stop = onUsage((r) => records.push(r))
    try {
      return { value: await run(), records }
    } finally {
      stop()
    }
  }

  test('legacy: today’s call on Sonnet 4.6, unchanged', async () => {
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const seen = fakeModels({ anthropic: [{ status: 400, error: 'not under test' }] })
    await assert.rejects(proposeSkillMap(opts))
    assert.equal(seen[0].provider, 'anthropic')
    assert.equal(seen[0].body.model, 'claude-sonnet-4-6')
  })

  test('v2: one call on Luna when the map passes, with the same schema, priced at Luna’s rates', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const seen = fakeModels({ openai: [reply(good)] })
    const { value, records } = await usage(() => proposeSkillMap(opts))
    assert.deepEqual(value, good)
    assert.equal(seen.length, 1)
    assert.equal(seen[0].body.model, 'gpt-6-luna')
    assert.deepEqual(seen[0].body.reasoning, { effort: 'medium' })
    assert.match(JSON.stringify(seen[0].body.text), /sameAsExistingId/, 'the structured output schema is the same')
    assert.deepEqual(records.map((r) => [r.task, r.model]), [['map-skills', 'gpt-6-luna']])
    // 2,000 input and 800 output tokens at USD 0.10 and 0.50 per million.
    assert.equal(records[0].costUsd, 0.0006)
  })

  test('v2: a map that fails its checks is asked for once more, told what failed; then the best is used', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const fabricated = [{ ...good[0], quote: 'Shapley values were invented in 1999 by a committee' }, good[1], good[2]]
    let seen = fakeModels({ openai: [reply(fabricated), reply(good)] })
    let out = await usage(() => proposeSkillMap(opts))
    assert.deepEqual(out.value, good)
    assert.equal(seen.length, 2)
    assert.match(seen[1].text, /didn't pass Lyceo's checks/)
    assert.match(seen[1].text, /aren't on any page of the material/)
    assert.deepEqual(out.records.map((r) => r.task), ['map-skills', 'map-skills-retry'])

    // Still failing, and no escalation model configured: two calls, never more.
    seen = fakeModels({ openai: [reply(fabricated)] })
    out = await usage(() => proposeSkillMap(opts))
    assert.equal(seen.length, 2)
    assert.deepEqual(out.value, fabricated, 'the best map is used; verifyIdeas marks the unfound quote inferred')
    assert.equal(verifyIdeas(out.value, PAGES, EXISTING)[0].origin, 'inferred')
  })

  test('v2: with Terra configured, a map still failing after the retry is escalated to it, once', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_MODEL_SKILL_MAP_ESCALATION = 'gpt-6.1-terra'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const empty: ProposedIdea[] = []
    const seen = fakeModels({ openai: [reply(empty), reply(empty), reply(good)] })
    const { value, records } = await usage(() => proposeSkillMap(opts))
    assert.deepEqual(value, good)
    assert.deepEqual(seen.map((s) => s.body.model), ['gpt-6-luna', 'gpt-6-luna', 'gpt-6.1-terra'])
    assert.deepEqual(records.map((r) => [r.task, r.escalatedFrom ?? null]), [['map-skills', null], ['map-skills-retry', null], ['map-skills-escalated', 'gpt-6-luna']])
  })

  test('v2: a provider failure is reported as it is, never moved to Sonnet, unless fallback is asked for', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_AI_FALLBACK = 'none'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    let seen = fakeModels({ openai: [{ status: 404, error: 'no access to gpt-6-luna' }], anthropic: [reply(good)] })
    await assert.rejects(proposeSkillMap(opts))
    assert.deepEqual(seen.map((s) => s.provider), ['openai'])

    delete process.env.LYCEO_AI_FALLBACK
    seen = fakeModels({ openai: [{ status: 404, error: 'no access to gpt-6-luna' }], anthropic: [reply(good)] })
    await assert.rejects(proposeSkillMap(opts), 'unset is no fallback for mapping too')
    assert.deepEqual(seen.map((s) => s.provider), ['openai'])

    process.env.LYCEO_AI_FALLBACK = 'legacy'
    seen = fakeModels({ openai: [{ status: 404, error: 'no access to gpt-6-luna' }], anthropic: [{ status: 400, error: 'Sonnet reached' }] })
    await assert.rejects(proposeSkillMap(opts), /Sonnet reached/)
    assert.deepEqual(seen.map((s) => s.provider), ['openai', 'anthropic'], 'explicitly asked: Sonnet is tried')
  })

  test('a missing OpenAI key is a configuration error, with no model call', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    const key = process.env.OPENAI_API_KEY
    delete process.env.OPENAI_API_KEY
    try {
      const { proposeSkillMap } = await import('../app/lib/server/learning')
      const seen = fakeModels({ anthropic: [reply(good)] })
      await assert.rejects(proposeSkillMap(opts), /needs OPENAI_API_KEY/)
      assert.equal(seen.length, 0)
    } finally {
      process.env.OPENAI_API_KEY = key
    }
  })

  test('an already-aborted map starts no provider call in either routing profile', async () => {
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    for (const profile of ['legacy', 'v2']) {
      process.env.LYCEO_AI_ROUTING = profile
      const controller = new AbortController()
      controller.abort()
      const seen = fakeModels({})
      await assert.rejects(proposeSkillMap({ ...opts, signal: controller.signal }), { name: 'AbortError' })
      assert.equal(seen.length, 0)
    }
  })

  for (const profile of ['legacy', 'v2']) test(`${profile}: cancelling an active map reaches the provider and starts no fallback`, { timeout: 5000 }, async () => {
    process.env.LYCEO_AI_ROUTING = profile
    process.env.LYCEO_AI_FALLBACK = 'legacy'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const controller = new AbortController()
    let started!: () => void
    const ready = new Promise<void>((resolve) => { started = resolve })
    let calls = 0
    const observed: { signal?: AbortSignal } = {}
    globalThis.fetch = async (input, init) => {
      calls++
      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
      assert.ok(signal, 'generateText forwards a cancellation signal to its fetch')
      observed.signal = signal
      started()
      return new Promise<Response>((_resolve, reject) => {
        if (signal.aborted) reject(signal.reason)
        else signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    }
    const pending = proposeSkillMap({ ...opts, signal: controller.signal })
    await ready
    controller.abort(new DOMException('The generation lease was lost', 'AbortError'))
    await assert.rejects(pending)
    assert.equal(observed.signal?.aborted, true)
    assert.equal(calls, 1)
  })

  test('cancellation after a returned map prevents the validation retry and optional escalation', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_MODEL_SKILL_MAP_ESCALATION = 'gpt-6.1-terra'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const { onUsage } = await import('../app/lib/server/usage')
    const controller = new AbortController()
    const seen = fakeModels({ openai: [reply([])] })
    const stop = onUsage((entry) => { if (entry.task === 'map-skills') controller.abort() })
    try {
      await assert.rejects(proposeSkillMap({ ...opts, signal: controller.signal }), { name: 'AbortError' })
      assert.equal(seen.length, 1, 'an invalid first map does not authorize another call after cancellation')
    } finally { stop() }
  })

  test('cancellation after a primary failure prevents the fallback provider request', async () => {
    process.env.LYCEO_AI_ROUTING = 'v2'
    process.env.LYCEO_AI_FALLBACK = 'legacy'
    const { proposeSkillMap } = await import('../app/lib/server/learning')
    const { onUsage } = await import('../app/lib/server/usage')
    const controller = new AbortController()
    const seen = fakeModels({ openai: [{ status: 404, error: 'primary failed' }], anthropic: [reply(good)] })
    const stop = onUsage((entry) => { if (entry.task === 'map-skills' && entry.model === 'gpt-6-luna') controller.abort() })
    try {
      await assert.rejects(proposeSkillMap({ ...opts, signal: controller.signal }), { name: 'AbortError' })
      assert.deepEqual(seen.map((call) => call.provider), ['openai'])
    } finally { stop() }
  })
})

describe('authorization and stored maps', () => {
  test('a material is only mapped for its owner', async () => {
    const { getMaterial } = await import('../app/lib/server/material-map')
    const { db } = memoryDb({ materials: [{ id: 9, user_id: 'owner', title: 'SHAP', status: 'extracted', academy_course_id: 1, policy: 'study' }] })
    await assert.rejects(getMaterial(db, 9, 'someone-else'), (e: { status?: number }) => e.status === 404)
    assert.equal((await getMaterial(db, 9, 'owner')).id, 9)
  })
})
