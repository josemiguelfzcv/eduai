import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { fakeModels } from './helpers/fakes'

// Corrective feedback v2 end to end with a fake OpenAI endpoint: the explanation goes back to the question it follows
// and states its correct answer (checked, rewritten once, and set from the answer key if it still doesn't), never gives
// a graded answer away, and a second round is told what the first said.

process.env.OPENAI_API_KEY = 'test-key'
process.env.ANTHROPIC_API_KEY = 'test-key'
process.env.LYCEO_USAGE_LOG = 'off'
delete process.env.LYCEO_SERVER_DATABASE_URL

const realFetch = globalThis.fetch
beforeEach(() => {
  process.env.LYCEO_AI_ROUTING = 'v2'
})
afterEach(() => {
  globalThis.fetch = realFetch
  delete process.env.LYCEO_AI_ROUTING
})

const reply = (backToQuestion: string) => ({
  text: JSON.stringify({
    misconception: 'You divided each score by the sum of the scores.',
    explanation:
      'Softmax exponentiates each score before dividing, so larger scores get far more than their share.\nWith scores 1 and 0: $e^1/(e^1+e^0) \\approx 0.73$.',
    backToQuestion,
    checkYourself: 'Softmax weights are never proportional to the raw scores.',
    page: 3,
    quote: 'the softmax normalizes the scores',
    inMaterial: true,
  }),
})

const input = {
  skill: { id: 1, name: 'Softmax attention weights', objective: null, excerpts: [{ materialId: 9, page: 3, text: 'Then the softmax normalizes the scores.', quote: null }] },
  question: { prompt: 'Scores are 2 and 0. What weight does the second token get?' },
  answer: '0',
  verdict: 'incorrect' as const,
  mistake: 'proportional normalization',
  solution: 'e^0/(e^2+e^0) = 0.12',
  correctAnswer: '0.12',
  round: 1 as const,
  firstExplanation: null,
  graded: false,
  expect: { correct: { type: 'number' as const, value: 0.12 }, graded: false },
  userId: '00000000-0000-4000-8000-000000000001',
  studySessionId: 1,
}

describe('corrective feedback v2', () => {
  test('it goes back to the question with the right answer, on GPT-6.2 Sol', async () => {
    const { writeExplanationV2 } = await import('../app/lib/server/learning')
    const seen = fakeModels({ openai: [reply('the second token gets 0.12, since e^0/(e^2+e^0) = 0.12.')] })
    const out = await writeExplanationV2(input)
    assert.equal(seen.length, 1)
    assert.equal(seen[0].body.model, 'gpt-6.2-sol')
    assert.match(seen[0].text, /Correct answer \(from the answer key\): 0\.12/)
    assert.match(out.explanation, /^You divided each score/)
    assert.match(out.explanation, /\nBack to the question: the second token gets 0\.12/)
    assert.match(out.explanation, /\nCheck yourself: /)
  })

  test('one that never states the answer is rewritten once, and then given the answer key’s answer', async () => {
    const { writeExplanationV2 } = await import('../app/lib/server/learning')
    let seen = fakeModels({ openai: [reply('it is small.'), reply('it gets 0.12.')] })
    let out = await writeExplanationV2(input)
    assert.equal(seen.length, 2)
    assert.match(seen[1].text, /A first version of this explanation had these problems/)
    assert.match(out.explanation, /Back to the question: it gets 0\.12\./)

    seen = fakeModels({ openai: [reply('it is small.')] })
    out = await writeExplanationV2(input)
    assert.equal(seen.length, 2)
    assert.match(out.explanation, /Back to the question: the correct answer is 0\.12\./)
  })

  test('on graded work the answer is never given, nor sent to the model', async () => {
    const { writeExplanationV2 } = await import('../app/lib/server/learning')
    const graded = { ...input, graded: true, expect: { ...input.expect, graded: true } }
    const seen = fakeModels({ openai: [reply('the answer is 0.12.')] })
    const out = await writeExplanationV2(graded)
    assert.doesNotMatch(seen[0].text, /Correct answer \(from the answer key\)/)
    assert.match(seen[0].text, /This is graded work: give the method and a hint/)
    assert.doesNotMatch(out.explanation, /0\.12/)
  })

  test('the second round is told what the first said, and to take a different approach', async () => {
    const { writeExplanationV2 } = await import('../app/lib/server/learning')
    const seen = fakeModels({ openai: [reply('it gets 0.12.')] })
    await writeExplanationV2({ ...input, round: 2, firstExplanation: 'First: softmax exponentiates, then divides.' })
    assert.match(seen[0].text, /genuinely different approach/)
    assert.match(seen[0].text, /First: softmax exponentiates, then divides\./)
  })
})
