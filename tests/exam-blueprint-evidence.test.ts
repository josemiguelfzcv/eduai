import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { afterEach, test } from 'node:test'
import { buildExam } from '../app/lib/server/exam-practice'
import { sampleText } from '../app/lib/exam-practice'
import { HttpError } from '../app/lib/server/auth'
import { fakeModels, memoryDb } from './helpers/fakes'

process.env.LYCEO_AI_ROUTING = 'v2'
process.env.OPENAI_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL
const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

const lecture = 'A professor’s example uses the ﬁrst feature to explain the prediction.'
const formula = String.raw`$P(X \ge t) \le \frac{E[X]}{t}$`
const file = (title: string, text: string) => ({ kind: 'file' as const, role: 'review_problems' as const, title, text })
const sources = [file('Lecture', lecture), file('Review problems', formula)]
const build = (files = sources) => buildExam(memoryDb({}).db, 'student', 1, 'Final', files, 2)
function id(prefix: string, text: string) {
  return prefix + '.' + createHash('sha256').update(text).digest('hex').slice(0, 8)
}
const proposal = (name: string, passageId: string | null) => ({ name, topic: 'Methods', context: 'Explain the method.', passageId })
const reply = (...skills: ReturnType<typeof proposal>[]) => ({ text: JSON.stringify({ profile: 'Practice', skills }) })

test('review retains verified skills, exact PDF typography and math, even if another proposed reference fails', async () => {
  const a = proposal('Explain the example', id('S1.P1', lecture))
  const b = proposal('Apply the bound', id('S2.P1', formula))
  const seen = fakeModels({ openai: [reply(
    { ...a, passageId: null }, a, b, b,
    proposal('Unsupported topic', id('S1.P1', formula)),
  )] })
  const { blueprint } = await build()
  assert.equal(seen.length, 1)
  assert.deepEqual(blueprint.skills.map(s => [s.name, s.source, s.quote]), [
    [a.name, 'Lecture', lecture], [b.name, 'Review problems', formula],
  ])
  assert.equal(blueprint.omittedSkills, 1)
  assert.deepEqual(blueprint.sources, ['Lecture', 'Review problems'])
  assert.ok(blueprint.sourceProcessing?.sources.every((s) => s.mode === 'full_text'))
  assert.ok(blueprint.sourceProcessing?.sources.every((s) => s.suppliedCharacters === s.usedCharacters))
})

test('passages keep long equations whole and never cite across a sampling gap', async () => {
  const longMath = '$' + 'x_i + '.repeat(100) + 'z$'
  const before = 'Work through the following example.'
  const after = 'Use the result to compare two cases.'
  const text = before + '\n' + longMath + '\n[…]\n' + after
  fakeModels({ openai: [reply(
    proposal('Formula', id('S1.P2', longMath)),
    proposal('Comparison', id('S1.P3', after)),
  )] })
  const { blueprint } = await build([file('Scanned worksheet', text)])
  assert.deepEqual(blueprint.skills.map(s => s.quote), [longMath, after])
  assert.equal(blueprint.omittedSkills, undefined)
})

test('an entirely unlinked or malformed proposal gets one repair using the same inputs', async () => {
  for (const first of [reply(proposal('Bad reference', 'missing')), { text: '{}' }]) {
    const seen = fakeModels({ openai: [first, reply(proposal('Recovered skill', id('S2.P1', formula)))] })
    const { blueprint } = await build()
    assert.equal(seen.length, 2)
    assert.equal(blueprint.skills[0].quote, formula)
  }
})

test('no invented skills are persisted when repair fails, and an explicitly empty plan stays empty', async () => {
  const seen = fakeModels({ openai: [reply(proposal('Invented', 'made-up'))] })
  await assert.rejects(build(), e => e instanceof HttpError && e.status === 422 && /verify any skills/.test(e.message))
  assert.equal(seen.length, 2)
  const empty = fakeModels({ openai: [reply()] })
  await assert.rejects(build(), /verify any skills/)
  assert.equal(empty.length, 1)
})

test('skill names fit the shared course model without truncating their supporting context', async () => {
  const supported = proposal('A'.repeat(120), id('S2.P1', formula))
  const fullContext = 'Explain the supporting course context in detail. '.repeat(12).trim()
  const valid = { ...supported, topic: 'T'.repeat(120), context: fullContext }
  for (const malformed of [{ ...valid, name: 'A'.repeat(121) }, { ...valid, topic: 'T'.repeat(121) }]) {
    const calls = fakeModels({ openai: [reply(malformed), reply(valid)] })
    const { blueprint } = await build()
    assert.equal(calls.length, 2)
    assert.equal(blueprint.skills[0].name, valid.name)
    assert.equal(blueprint.skills[0].topic, valid.topic)
    assert.equal(blueprint.skills[0].context, fullContext)
  }
})

test('source metadata records per-material sampling under the 18k and shared 88k text budgets', async () => {
  const intro = 'Introduction'.repeat(15)
  const longText = intro + '\n\n' + 'Course evidence and worked examples. '.repeat(1000)
  for (const count of [1, 6]) {
    const files = Array.from({ length: count }, (_, i) => file('Lecture ' + (i + 1), longText))
    fakeModels({ openai: [reply(proposal('Explain the example', id('S1.P1', intro)))] })
    const { blueprint } = await build(files)
    const records = blueprint.sourceProcessing!.sources
    assert.equal(blueprint.sourceProcessing!.policyVersion, 'text-sampling-v1')
    assert.equal(records.length, count)
    assert.deepEqual(records.map((s) => s.title), files.map((s) => s.title))
    assert.ok(records.every((s) => s.mode === 'sampled' && !s.sampledBeforeBuild))
    assert.ok(records.every((s) => s.suppliedCharacters === longText.length))
    assert.ok(records.every((s) => s.limitCharacters === (count === 1 ? 18000 : Math.floor(88000 / 6))))
    assert.ok(records.every((s) => s.usedCharacters <= s.limitCharacters))
    assert.ok(records.reduce((sum, s) => sum + s.usedCharacters, 0) <= 88000)
  }
})

test('a source sampled in the browser is not reported as complete just because it now fits the server budget', async () => {
  const intro = 'Introduction'.repeat(15)
  const longText = intro + '\n\n' + 'Course evidence and worked examples. '.repeat(1000)
  const supplied = sampleText(longText, 18000)
  fakeModels({ openai: [reply(proposal('Explain the example', id('S1.P1', intro)))] })
  const { blueprint } = await build([file('Previously sampled lecture', supplied)])
  const source = blueprint.sourceProcessing!.sources[0]
  assert.equal(source.mode, 'sampled')
  assert.equal(source.sampledBeforeBuild, true)
  assert.equal(source.suppliedCharacters, supplied.length)
  assert.equal(source.usedCharacters, supplied.length)
})
