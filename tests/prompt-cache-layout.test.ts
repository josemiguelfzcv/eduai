import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cannedAnswers, FIGURES_LIMITS, LESSON_MODEL } from '../bench/figures/harness'
import { materialById, TAUGHT } from '../bench/figures/materials'
import { runAll } from '../bench/figures/run'
import { fakeProviders } from '../bench/teach/fake'
import { Ledger } from '../bench/teach/ledger'
import { DEPTHS, type TechnicalDepth } from '../app/lib/depth'
import { repairSection } from '../app/lib/lesson-checks'
import { rewriteRequest, sectionRequestV2 } from '../app/lib/server/prompts-v2'
import { events, fakeModels, memoryDb } from './helpers/fakes'
import { CLOCK, done, keptLesson, MATERIAL_ID, seedFor, USER } from './helpers/figure-lessons'
import { cannedSection, NOTES } from './helpers/prompt-hashes'

// LYCEO_LESSON_CACHE=instructions, experimental: a section's request arranged so that its system message is the
// same for every section of every lesson, and can be cached. Nothing is added to what a section is told and nothing
// is taken away: what depends on the section moves from the system message to the prompt, in the words it had.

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
  delete process.env.LYCEO_FIGURES
})

/** Every section of the three lessons (planned with figures), as it is asked for in each arrangement. */
function requests(depth: TechnicalDepth) {
  return TAUGHT.flatMap((m) => {
    const lesson = keptLesson(m, true)
    const written: Record<string, string> = {}
    return lesson.outline.map((s) => {
      const base = {
        lectureTitle: m.title,
        outline: lesson.outline,
        plan: lesson.plan,
        sectionId: s.id,
        skillNames: m.skills.filter((k) => s.skillIds.includes(k.id)).map((k) => k.name),
        written: { ...written },
        pages: m.pages,
        notes: NOTES,
        graded: false,
        depth,
        figures: true,
      }
      written[s.id] = repairSection(cannedSection(m, s, lesson.plan), s.title)
      return { m, section: s, usual: sectionRequestV2(base), stable: sectionRequestV2({ ...base, layout: 'stable' }) }
    })
  })
}
const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean)
const both = (r: { system: string; prompt: string }) => [...lines(r.system), ...lines(r.prompt)]

describe('the stable arrangement of a section’s request', () => {
  test('its system message is one and the same for every section of every lesson at a depth, and long enough to cache', () => {
    const systems = new Set<string>()
    for (const depth of DEPTHS) {
      const teaching = requests(depth).filter((r) => r.section.kind !== 'introduction')
      assert.equal(teaching.length, 16)
      const mine = new Set(teaching.map((r) => r.stable.system))
      assert.equal(mine.size, 1, `${depth}: sections of three lectures, with and without a figure, a worked example, or their own kind`)
      assert.ok(teaching.every((r) => 'stableSystem' in r.stable && r.stable.stableSystem === true && !('stableSystem' in r.usual)))
      assert.ok(new Set(teaching.map((r) => r.usual.system)).size >= 10, 'as usually arranged, nearly every section has its own')
      const [system] = mine
      // The provider caches a prefix of 1,024 tokens or more: about 4,470 characters of this text.
      assert.ok(system.length > 4800, `${system.length} characters`)
      assert.doesNotMatch(system, /minutes of reading|Work an example with concrete numbers|Interactive figure|About this student|This is the closing section/)
      systems.add(system)
    }
    assert.equal(systems.size, DEPTHS.length, 'each depth has its own, and no more')
  })

  test('it says everything the usual request says, in the same words, and adds nothing but where to find it', () => {
    for (const depth of DEPTHS)
      for (const { m, section, usual, stable } of requests(depth).filter((r) => r.section.kind !== 'introduction')) {
        const label = `${m.id} ${section.id} ${depth}`
        const [before, after] = [both(usual), both(stable)]
        const gone = before.filter((l) => !after.includes(l))
        const added = after.filter((l) => !before.includes(l))
        // One sentence is reworded, because it held the section's reading time; the time itself is said with the section.
        assert.equal(gone.length, 1, label)
        assert.match(gone[0], new RegExp(`^- Depth follows difficulty: .* The plan gives this section about ${section.minutes} minutes of reading; that is the size the idea warrants, not a limit\\.`), label)
        assert.deepEqual(
          added.map((l) => l.replace(/^(- Depth follows difficulty: ).*( The plan gives each section a reading time, stated with the section below; that is the size the idea warrants, not a limit\.).*$/, '$1…$2')),
          ['- Depth follows difficulty: … The plan gives each section a reading time, stated with the section below; that is the size the idea warrants, not a limit.', 'For this section in particular:', `- The plan gives this section about ${section.minutes} minutes of reading.`],
          label,
        )
        assert.equal(after.length, before.length + 2, `${label}: no line is said twice or lost`)
        // What depends on the section is now said with it, in the prompt.
        assert.match(stable.prompt, new RegExp(`For this section in particular:\\n(- Work an example with concrete numbers[^\\n]*\\n)?- The plan gives this section about ${section.minutes} minutes of reading\\.`), label)
        assert.ok(stable.prompt.includes(NOTES) && !stable.system.includes(NOTES), label)
        assert.equal(stable.prompt.includes('Interactive figure. The plan gives this section'), usual.system.includes('Interactive figure. The plan gives this section'), label)
        assert.equal(stable.maxOutputTokens, usual.maxOutputTokens)
        assert.ok(Math.abs(stable.system.length + stable.prompt.length - usual.system.length - usual.prompt.length) < 160, `${label}: the same size`)
      }
  })

  test('the introduction, whose instructions are its own, is asked for as usual; a rewrite keeps its section’s instructions', () => {
    const all = requests('medium')
    for (const r of all.filter((x) => x.section.kind === 'introduction')) assert.deepEqual(r.stable, r.usual)
    const { usual, stable } = all.find((x) => x.section.kind !== 'introduction')!
    const again = rewriteRequest(stable, 'A draft.', [{ code: 'empty', message: 'It is too short.' }])
    assert.equal(again.system, stable.system)
    assert.equal('stableSystem' in again && again.stableSystem, true)
    assert.ok(!('stableSystem' in rewriteRequest(usual, 'A draft.', [])))
  })
})

describe('sent with the cache setting', () => {
  const BST = materialById('binary-search-trees')
  const marked = (body: Record<string, unknown>) => (body.input as Record<string, unknown>[]).filter((item) => JSON.stringify(item).includes('prompt_cache_breakpoint'))

  test('instructions: the system message is marked as what to cache, and nothing else is; unset or none, nothing is marked', async () => {
    const { writeSection } = await import('../app/lib/server/lessons')
    const lesson = keptLesson(BST, false)
    const write = async (index: number) => {
      const before = lesson.outline.slice(0, index).map((s) => done(s.id, repairSection(cannedSection(BST, s, lesson.plan), s.title)))
      const { db } = memoryDb(seedFor(BST, { lesson, sections: before }))
      const seen = fakeModels({ openai: [{ text: cannedSection(BST, lesson.outline[index], lesson.plan) }] })
      const out = await events(await writeSection(db, USER, MATERIAL_ID, lesson.outline[index].id, CLOCK))
      assert.equal(out.at(-1)?.type, 'complete')
      assert.equal(seen.length, 1)
      return seen[0].body
    }
    for (const setting of [undefined, 'none']) {
      if (setting) process.env.LYCEO_LESSON_CACHE = setting
      assert.deepEqual(marked(await write(1)), [])
    }
    process.env.LYCEO_LESSON_CACHE = 'instructions'
    const [second, third, intro] = [await write(1), await write(2), await write(0)]
    for (const body of [second, third]) {
      assert.deepEqual(body.prompt_cache_options, { mode: 'explicit' })
      const items = marked(body)
      assert.equal(items.length, 1)
      assert.equal(items[0], (body.input as unknown[])[0], 'the first message of the request')
      assert.ok(['system', 'developer'].includes(String(items[0].role)))
      assert.match(JSON.stringify(items[0]), /"prompt_cache_breakpoint":\{"mode":"explicit"\}/)
      assert.match(JSON.stringify(items[0]), /The plan gives each section a reading time, stated with the section below/)
    }
    assert.equal(JSON.stringify((second.input as unknown[])[0]), JSON.stringify((third.input as unknown[])[0]), 'two sections, one and the same first message: the second can read what the first wrote')
    // The introduction is not cached at all: its instructions are its own and too short to be worth a write.
    assert.deepEqual(intro.prompt_cache_options, { mode: 'explicit' })
    assert.deepEqual(marked(intro), [])
  })

  test('the figures evaluation sends the same: one marked message per teaching section, none for a plan or an introduction', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'lyceo-layout-test-'))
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
      cache: 'instructions',
    })
    assert.equal(result.cache, 'instructions')
    assert.equal(result.sections.filter((s) => s.status === 'complete').length, 6, 'the sections pass the same checks, arranged this way')
    assert.equal(bodies.length, 7)
    assert.ok(bodies.every((b) => JSON.stringify(b.prompt_cache_options) === '{"mode":"explicit"}'))
    assert.deepEqual(bodies.map((b) => marked(b).length), [0, 0, 1, 1, 1, 1, 1])
    const first = bodies.slice(2).map((b) => JSON.stringify((b.input as unknown[])[0]))
    assert.equal(new Set(first).size, 1, 'five sections, one cached message')
  })
})
