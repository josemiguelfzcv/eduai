import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CANNED_PLANS } from '../bench/figures/canned'
import { cannedAnswers, FIGURES_LIMITS, LESSON_MODEL } from '../bench/figures/harness'
import { materialById } from '../bench/figures/materials'
import { report, summary } from '../bench/figures/report'
import { runAll } from '../bench/figures/run'
import { fakeProviders } from '../bench/teach/fake'
import { Ledger } from '../bench/teach/ledger'
import { repairSection } from '../app/lib/lesson-checks'
import { CACHE_BREAKPOINT, lessonCache, withLessonCache } from '../app/lib/server/prompt-cache'
import { events, fakeModels, memoryDb } from './helpers/fakes'
import { CLOCK, done, keptLesson, MATERIAL_ID, seedFor, USER } from './helpers/figure-lessons'
import { cannedSection } from './helpers/prompt-hashes'

// The prompt cache and a lesson's calls. Left to the provider, every request is written to the cache whole (billed
// at 1.25 times the input price) and none is ever read back. LYCEO_LESSON_CACHE=none sends the same requests with
// caching off. It is now the default; explicit implicit preserves the historical comparison. Ask is untouched.

process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
beforeEach(() => {
  process.env.LYCEO_AI_ROUTING = 'v2'
  process.env.LYCEO_AI_FALLBACK = 'none'
})
afterEach(() => {
  globalThis.fetch = realFetch
  delete process.env.LYCEO_AI_ROUTING
  delete process.env.LYCEO_AI_FALLBACK
  delete process.env.LYCEO_LESSON_CACHE
})

const BST = materialById('binary-search-trees')
const without = (body: Record<string, unknown>, key: string) => Object.fromEntries(Object.entries(body).filter(([k]) => k !== key))

describe('LYCEO_LESSON_CACHE', () => {
  test('defaults to no writes and retains the two explicit opt-in settings', () => {
    for (const value of [undefined, '', 'on', 'off', 'true', 'explicit', 'no']) assert.equal(lessonCache({ LYCEO_LESSON_CACHE: value }), 'none', `${value}`)
    assert.equal(lessonCache({ LYCEO_LESSON_CACHE: ' implicit ' }), 'implicit')
    assert.equal(lessonCache({ LYCEO_LESSON_CACHE: ' None ' }), 'none')
    assert.equal(lessonCache({ LYCEO_LESSON_CACHE: 'instructions' }), 'instructions')
  })

  test('anything but the provider’s own turns its caching off, for OpenAI only, and changes nothing else of a call', () => {
    const openai = { openai: { serviceTier: 'default', store: false, reasoningEffort: 'medium' } }
    assert.equal(withLessonCache(openai, 'implicit'), openai)
    assert.deepEqual(withLessonCache(openai, 'none'), { openai: { ...openai.openai, promptCacheOptions: { mode: 'explicit' } } })
    assert.deepEqual(withLessonCache(openai, 'instructions'), withLessonCache(openai, 'none'))
    const claude = { anthropic: { effort: 'high' } }
    assert.equal(withLessonCache(claude, 'none'), claude)
    assert.equal(withLessonCache(undefined, 'none'), undefined)
    assert.deepEqual(CACHE_BREAKPOINT, { openai: { promptCacheBreakpoint: { mode: 'explicit' } } })
  })
})

describe('a lesson’s calls', () => {
  const plan = async () => {
    const { ensureLesson } = await import('../app/lib/server/lessons')
    const { db } = memoryDb(seedFor(BST))
    const seen = fakeModels({ openai: [{ text: JSON.stringify(CANNED_PLANS[BST.id]) }] })
    await ensureLesson(db, USER, MATERIAL_ID)
    return seen[0].body
  }
  const section = async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const lesson = keptLesson(BST, false)
    const first = lesson.outline[0]
    const { db } = memoryDb(seedFor(BST, { lesson, sections: [done(first.id, repairSection(cannedSection(BST, first, lesson.plan), first.title))] }))
    const seen = fakeModels({ openai: [{ text: cannedSection(BST, lesson.outline[1], lesson.plan) }] })
    const out = await events(await writeSection(db, USER, MATERIAL_ID, lesson.outline[1].id, CLOCK))
    assert.equal(out.at(-1)?.type, 'complete')
    return seen[0].body
  }

  test('implicit explicitly preserves the historical provider behavior', async () => {
    process.env.LYCEO_LESSON_CACHE = 'implicit'
    for (const body of [await plan(), await section()]) {
      assert.ok(!('prompt_cache_options' in body))
      assert.doesNotMatch(JSON.stringify(body), /prompt_cache/)
    }
  })

  test('default and none send the very same historical requests except for cache options', async () => {
    process.env.LYCEO_LESSON_CACHE = 'implicit'
    const before = { plan: await plan(), section: await section() }
    delete process.env.LYCEO_LESSON_CACHE
    const after = { plan: await plan(), section: await section() }
    process.env.LYCEO_LESSON_CACHE = 'none'
    assert.deepEqual({ plan: await plan(), section: await section() }, after)
    for (const call of ['plan', 'section'] as const) {
      assert.deepEqual(after[call].prompt_cache_options, { mode: 'explicit' }, call)
      assert.deepEqual(without(after[call], 'prompt_cache_options'), before[call], `${call}: nothing else of the request changes`)
      assert.doesNotMatch(JSON.stringify(after[call]), /prompt_cache_breakpoint/, 'and nothing is marked to be cached')
    }
  })

  test('Ask Lyceo is called as always, whatever the setting', async () => {
    const { askLyceo } = await import('../app/lib/server/lessons')
    const lesson = keptLesson(BST, false)
    const first = lesson.outline[0]
    const ask = async () => {
      const { db } = memoryDb(seedFor(BST, { lesson, sections: [done(first.id, repairSection(cannedSection(BST, first, lesson.plan), first.title))] }))
      const seen = fakeModels({ openai: [{ text: 'A search goes left when the value it looks for is smaller than the key it stands on.' }] })
      const out = await events(await askLyceo(db, USER, MATERIAL_ID, { message: 'Why does a search go left?', context: null }, CLOCK))
      assert.equal(out.at(-1)?.type, 'complete')
      return seen[0].body
    }
    const before = await ask()
    process.env.LYCEO_LESSON_CACHE = 'none'
    assert.deepEqual(await ask(), before)
    assert.ok(!('prompt_cache_options' in before))
  })
})

describe('the figures evaluation with the same setting', () => {
  const run = async (cache?: 'none' | 'implicit') => {
    const outDir = mkdtempSync(join(tmpdir(), 'lyceo-cache-test-'))
    const fake = fakeProviders(cannedAnswers())
    const bodies: Record<string, unknown>[] = []
    const fetch = ((input: unknown, init?: RequestInit) => {
      if (init?.body) bodies.push(JSON.parse(String(init.body)))
      return fake.fetch(input as never, init)
    }) as typeof globalThis.fetch
    const result = await runAll({
      ledger: new Ledger(join(outDir, 'ledger.jsonl'), FIGURES_LIMITS, 'test-run'),
      fetch,
      keys: { anthropicKey: 'dry', openaiKey: 'dry' },
      outDir,
      runId: 'test-run',
      dryRun: true,
      model: LESSON_MODEL,
      lectures: [BST.id],
      parts: { controls: false, pairs: false, plansOff: false },
      cache,
    })
    return { result, bodies }
  }

  test('benchmark default matches app none; the implicit historical comparison must be explicit', async () => {
    const usual = await run('implicit')
    const off = await run('none')
    const byDefault = await run()
    assert.equal(usual.result.cache, 'implicit')
    assert.equal(off.result.cache, 'none')
    assert.equal(byDefault.result.cache, 'none')
    assert.deepEqual(byDefault.bodies, off.bodies)
    assert.equal(usual.bodies.length, 7)
    assert.ok(usual.bodies.every((b) => !('prompt_cache_options' in b)))
    assert.ok(off.bodies.every((b) => JSON.stringify(b.prompt_cache_options) === '{"mode":"explicit"}'))
    assert.deepEqual(off.bodies.map((b) => without(b, 'prompt_cache_options')), usual.bodies)
  })

  test('its report says how every input token was billed, and how much of the output was reasoning', async () => {
    const { result } = await run('none')
    const s = summary(result)
    const all = [...result.plans, ...result.sections]
    assert.equal(s.outputTokens, all.reduce((n, x) => n + x.outputTokens, 0))
    assert.ok(s.outputTokens > 0 && s.reasoningTokens <= s.outputTokens)
    assert.ok(s.inputTokens + s.cacheWriteTokens + s.cacheReadTokens > 0)
    const text = report(result)
    assert.match(text, /## Tokens and the prompt cache\n\nPrompt cache: off \(LYCEO_LESSON_CACHE=none\)\./)
    assert.match(text, /\| Calls \| Input, plain \| Input, written to cache \| Input, read from cache \| Output \| of which reasoning \|/)
    assert.match(text, new RegExp(`Reasoning is part of the output count: ${s.reasoningTokens} of ${s.outputTokens} output tokens\\.`))
  })
})
