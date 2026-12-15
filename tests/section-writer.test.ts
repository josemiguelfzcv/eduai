import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { writeCheckedSection, SECTION_FAILED, type SectionOutcome } from '../app/lib/server/section-writer'
import { followEvents, readEvents, type StreamEvent } from '../app/lib/stream-events'
import { aroundQuote, boundedHistory, buildAskContext, notationFor } from '../app/lib/server/ask-context'
import { explanationText } from '../app/lib/server/prompts-v2'
import { checkExplanation } from '../app/lib/lesson-checks'
import { FIGURE_SECTIONS } from '../bench/figures/canned'

// The section writer's states and limits with fake model calls, the event protocol the browser reads, the context Ask
// Lyceo is given, and corrective feedback's answer check. No database and no provider.

const words = (n: number) => Array.from({ length: n }, (_, i) => `Idea ${i + 1} is explained here in plain words.`).join(' ')
const GOOD = `${words(40)}\n\n$$a^2 + b^2 = c^2$$\n\n${words(5)}`
const THIN = `Too short. ${words(2)}`
const expect = { id: 's1', title: 'Right triangles', kind: 'concept' as const, minutes: 5, concepts: [], workedExample: false }
const first = { system: 'sys', prompt: 'write s1', maxOutputTokens: 100 }

function harness(replies: (string | Error | { text: string; finishReason: string })[], extra: Partial<Parameters<typeof writeCheckedSection>[0]> = {}) {
  const emitted: StreamEvent[] = []
  const saved: SectionOutcome[] = []
  const requests: string[] = []
  let i = 0
  const run = writeCheckedSection({
    expect,
    first,
    rewrite: (draft, problems) => ({ ...first, prompt: `rewrite:${draft.slice(0, 20)}:${problems.map((p) => p.code).join(',')}` }),
    call: async (req, _attempt, onText) => {
      requests.push(req.prompt)
      const r = replies[Math.min(i++, replies.length - 1)]
      if (r instanceof Error) throw r
      const out = typeof r === 'string' ? { text: r, finishReason: 'stop' } : r
      onText(out.text)
      return out
    },
    classify: (err) => ((err as Error).message === 'config' ? 'config' : 'provider'),
    emit: (e) => emitted.push(e),
    save: async (o) => void saved.push(o),
    ...extra,
  })
  return { run, emitted, saved, requests }
}

describe('the section writer', () => {
  test('complete on the first try: one call, saved complete, nothing reset', async () => {
    const h = harness([GOOD])
    const out = await h.run
    assert.equal(out?.status, 'complete')
    assert.equal(h.requests.length, 1)
    assert.equal(h.saved.length, 1)
    assert.ok(!h.emitted.some((e) => e.type === 'reset'))
  })

  test('a checked numerical contradiction is rewritten, not hidden by removing its figure', async () => {
    const correct = FIGURE_SECTIONS['normal-distribution']['How much lies near the mean']
    const wrong = correct.replace('The shaded area from $60$ to $80$ is $0.6827$', 'The shaded area from $60$ to $80$ is $0.75$')
    const h = harness([wrong, correct])
    const out = await h.run
    assert.equal(out?.status, 'complete')
    assert.equal(out?.attempts, 2)
    assert.match(h.requests[1], /figure-text-mismatch/)
    assert.match(out!.content, /:::figure/)
    assert.doesNotMatch(out!.content, /is \$0\.75\$/)
  })

  test('an unresolved numerical contradiction is never saved or emitted as complete', async () => {
    const correct = FIGURE_SECTIONS['normal-distribution']['How much lies near the mean']
    const wrong = correct.replace('The shaded area from $60$ to $80$ is $0.6827$', 'The shaded area from $60$ to $80$ is $0.75$')
    const h = harness([wrong], { maxAttempts: 1 })
    const out = await h.run
    assert.equal(out?.status, 'failed')
    assert.ok(out?.problems.some((p) => p.code === 'figure-text-mismatch'))
    assert.ok(!h.saved.some((s) => s.status === 'complete'))
    assert.ok(!h.emitted.some((e) => e.type === 'complete'))
  })

  test('three failing drafts: the best one is kept as failed, and the student is told, with a retry', async () => {
    const h = harness([THIN, '', THIN])
    const out = await h.run
    assert.equal(out?.status, 'failed')
    assert.equal(out?.attempts, 3)
    assert.equal(out?.content, THIN)
    assert.deepEqual(h.emitted.at(-1), { type: 'failed', message: SECTION_FAILED.checks, retryable: true })
    assert.match(h.requests[1], /^rewrite:Too short/)
  })

  test('a provider failure with no draft saves nothing; a configuration error says retrying won’t help', async () => {
    let h = harness([new Error('outage')])
    assert.equal(await h.run, null)
    assert.equal(h.saved.length, 0)
    assert.deepEqual(h.emitted.at(-1), { type: 'failed', message: SECTION_FAILED.provider, retryable: true })
    h = harness([new Error('config')])
    await h.run
    assert.deepEqual(h.emitted.at(-1), { type: 'failed', message: SECTION_FAILED.config, retryable: false })
  })

  test('a provider failure after a failing draft keeps that draft for the next try', async () => {
    const h = harness([THIN, new Error('outage')])
    const out = await h.run
    assert.equal(out?.status, 'failed')
    assert.equal(h.saved.at(-1)?.content, THIN)
    assert.deepEqual(h.emitted.at(-1), { type: 'failed', message: SECTION_FAILED.provider, retryable: true })
  })

  test('no rewrite starts that can’t finish before the deadline', async () => {
    let clock = 0
    const h = harness([THIN, GOOD], {
      budgetMs: 100_000,
      now: () => clock,
      call: async (req, _a, onText) => {
        clock += 60_000
        onText(THIN)
        return { text: THIN, finishReason: 'stop' }
      },
    })
    const out = await h.run
    assert.equal(out?.attempts, 1, 'a second 60-second attempt would end past the 100-second budget')
    assert.deepEqual(h.emitted.at(-1), { type: 'failed', message: SECTION_FAILED.time, retryable: true })
  })

  test('a draft cut off by the output limit is rewritten, never kept as complete', async () => {
    const h = harness([{ text: GOOD, finishReason: 'length' }, GOOD])
    const out = await h.run
    assert.equal(out?.status, 'complete')
    assert.match(h.requests[1], /cut-off/)
  })

  test('a retry starts from the kept draft and counts every call', async () => {
    const h = harness([GOOD], { previous: { draft: THIN, problems: [{ code: 'empty', message: 'too short' }], attempts: 3 } })
    const out = await h.run
    assert.equal(out?.status, 'complete')
    assert.equal(out?.attempts, 4)
    assert.match(h.requests[0], /^rewrite:Too short\..*:empty$/)
    assert.deepEqual(h.emitted[0], { type: 'state', state: 'retrying', attempt: 1 })
  })

  test('the student leaving stops the writing without a failure message', async () => {
    const leave = new AbortController()
    leave.abort()
    const h = harness([GOOD], {
      signal: leave.signal,
      call: async (_r, _a, _t, signal) => {
        assert.ok(signal.aborted)
        throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      },
    })
    await h.run
    assert.ok(!h.emitted.some((e) => e.type === 'failed'))
  })
})

describe('the event protocol', () => {
  test('events split across chunks are read whole, and a rewrite replaces the draft', () => {
    const lines = [
      { type: 'state', state: 'generating', attempt: 1 },
      { type: 'delta', text: 'Draft ' },
      { type: 'delta', text: 'one' },
      { type: 'reset' },
      { type: 'delta', text: 'Final' },
      { type: 'complete', content: 'Final.' },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n')
    const follow = followEvents()
    let rest = ''
    const drafts: string[] = []
    for (const piece of [lines.slice(0, 37), lines.slice(37, 90), `${lines.slice(90)}\nnot json\n`]) {
      const read = readEvents(rest + piece)
      rest = read.rest
      for (const e of read.events) {
        follow.apply(e)
        if (e.type === 'delta' || e.type === 'reset') drafts.push(follow.draft)
      }
    }
    assert.deepEqual(drafts, ['Draft ', 'Draft one', '', 'Final'])
    assert.deepEqual(follow.end, { content: 'Final.' })
  })
})

describe('Ask Lyceo’s context', () => {
  const section = `### The kernel

The **kernel** weights each sample by its distance to $x$.

$$\\pi_x(z) = \\exp(-D(x,z)^2/\\sigma^2)$$

A small $\\sigma$ keeps only very close samples.

${words(30)}

${words(10)}

${words(12)}

Unrelated paragraph far below.`
  const outline = [
    { id: 's1', title: 'Sampling', goal: 'Sample around x.', kind: 'concept' as const, skillIds: [1], pages: [1], minutes: 5 },
    { id: 's2', title: 'The kernel', goal: 'Weight the samples.', kind: 'concept' as const, skillIds: [2], pages: [2], minutes: 5, concepts: ['Proximity kernel'] },
  ]
  const plan = {
    version: 'lesson-v2' as const,
    concepts: [{ name: 'Proximity kernel', dependsOn: [], keyResult: '$\\pi_x(z)$', mistakes: ['Thinking a larger sigma is more local.'] }],
    notation: [
      { symbol: '$\\sigma$', meaning: 'the kernel width' },
      { symbol: '$\\Omega(g)$', meaning: 'the complexity of g' },
    ],
  }

  test('a selected passage brings the teaching around it, not the whole section', () => {
    const around = aroundQuote('s2', section, 'A small σ keeps only'.replace('σ', '$\\sigma$'))
    assert.ok(around?.includes('\\pi_x(z)'))
    assert.ok(!around?.includes('Unrelated paragraph far below'))
  })

  test('the notation it relies on, the section’s mistakes, earlier sections and the student’s state', () => {
    assert.deepEqual(notationFor(plan, 'what does $\\sigma$ do').map((n) => n.meaning), ['the kernel width'])
    const ctx = buildAskContext({
      lectureTitle: 'LIME',
      outline,
      sections: { s1: `We **sample** points around $x$. ${words(20)}`, s2: section },
      plan,
      sectionId: 's2',
      quote: 'A small $\\sigma$ keeps only very close samples.',
      question: 'Why does a small sigma make it more local? See p. 9',
      history: [],
      skills: [
        { id: 2, name: 'Kernel weighting', state: 'needs_practice', reason: 'Two wrong answers on kernel width.' },
        { id: 1, name: 'Sampling', state: 'confirmed', reason: 'Right every time.' },
      ],
      pages: [
        { n: 2, text: 'The kernel page.' },
        { n: 9, text: 'Page nine, which the student named.' },
        { n: 20, text: 'A page nobody needs.' },
      ],
    })
    assert.match(ctx.background, /The passage they selected/)
    assert.match(ctx.background, /the kernel width/)
    assert.doesNotMatch(ctx.background, /complexity of g/)
    assert.match(ctx.background, /Thinking a larger sigma is more local/)
    assert.match(ctx.background, /"Sampling": introduced sample/)
    assert.match(ctx.background, /Two wrong answers on kernel width/)
    assert.doesNotMatch(ctx.background, /Right every time/, 'only the skills of the section being read')
    assert.match(ctx.background, /Page nine/)
    assert.doesNotMatch(ctx.background, /A page nobody needs/)
    assert.deepEqual(ctx.struggling, ['Kernel weighting'])
  })

  test('the conversation is bounded, most recent first kept, and starts with the student', () => {
    const turns = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 ? 'lyceo' : 'student') as 'lyceo' | 'student', content: `turn ${i} ${'x'.repeat(400)}` }))
    const h = boundedHistory(turns, 3000)
    assert.ok(h.length < 12 && h.length > 2)
    assert.equal(h[0].role, 'user')
    assert.match(h.at(-1)!.content, /^turn 29/)
  })
})

describe('corrective feedback', () => {
  test('the board text keeps the four parts in order, and the answer check reads the line back to the question', () => {
    const text = explanationText({
      misconception: 'You divided each score by the sum of the scores.',
      explanation: 'Softmax exponentiates first.\n$$e^{2} / (e^{2} + e^{0}) \\approx 0.88$$',
      backToQuestion: 'the weights are 0.88 and 0.12.',
      checkYourself: 'Weights from softmax are never proportional to the raw scores.',
    })
    const lines = text.split('\n')
    assert.equal(lines[0], 'You divided each score by the sum of the scores.')
    assert.equal(lines.at(-2), 'Back to the question: the weights are 0.88 and 0.12.')
    assert.match(lines.at(-1)!, /^Check yourself: /)
    const expectation = { correct: { type: 'number' as const, value: 0.12 }, graded: false }
    assert.ok(checkExplanation(`${'Softmax exponentiates the scores before dividing. '.repeat(5)}`, 'the weights are 0.88 and 0.12.', expectation).ok)
    // A "2" inside $x^2$ elsewhere is not the answer 2.
    const two = { correct: { type: 'number' as const, value: 2 }, graded: false }
    assert.equal(checkExplanation(`Consider $x^2$ and ${'more words here '.repeat(10)}`, 'Back to the question: it is 4.', two).ok, false)
  })
})
