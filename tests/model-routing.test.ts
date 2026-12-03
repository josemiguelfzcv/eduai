import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { APICallError } from 'ai'
import { escalation, route, type AskSignals } from '../app/lib/server/model-routing'
import { ModelConfigError, outputRoom, providerOf, providerOptions, requireKey } from '../app/lib/server/models'
import { failedBeforeProvider, failureOf, withFallback } from '../app/lib/server/model-call'
import { estimateModelUsd } from '../app/lib/server/budget'
import { modelCost, openaiCost } from '../app/lib/server/usage'

// Which model does which job, when Ask Lyceo hands a question to the stronger model, what a provider failure leads
// to, and what the OpenAI models cost. Pure configuration: no environment is read but the one each test passes.

describe('routing', () => {
  test('legacy (the default) is today’s Lyceo: every task on LYCEO_MODEL or Sonnet 4.6, no fallback', () => {
    for (const task of ['lesson-plan', 'lesson-section', 'explanation', 'ask', 'ask-escalated', 'grade'] as const) {
      assert.deepEqual(route(task, {}), { task, profile: 'legacy', model: 'claude-sonnet-4-6', fallback: null })
      assert.equal(route(task, { LYCEO_MODEL: 'claude-sonnet-5-5' }).model, 'claude-sonnet-5-5')
    }
    // A Claude id the table doesn't list still goes to Claude, as LYCEO_MODEL always has.
    assert.equal(route('ask', { LYCEO_MODEL: 'claude-opus-4-6' }).model, 'claude-opus-4-6')
    assert.equal(providerOf('claude-opus-4-6'), 'anthropic')
  })

  test('v2: Sol writes lessons and feedback, Luna answers Ask Lyceo and escalates to Sol; the rest stays put', () => {
    const env = { LYCEO_AI_ROUTING: 'v2' }
    assert.equal(route('lesson-plan', env).model, 'gpt-6.2-sol')
    assert.equal(route('lesson-section', env).model, 'gpt-6.2-sol')
    assert.equal(route('explanation', env).model, 'gpt-6.2-sol')
    assert.equal(route('ask', env).model, 'gpt-6-luna')
    assert.equal(route('ask-escalated', env).model, 'gpt-6.2-sol')
    assert.equal(route('grade', env).model, 'claude-sonnet-4-6')
    assert.equal(route('questions', env).model, 'claude-sonnet-4-6')
    assert.equal(route('ask', env).fallback, 'claude-sonnet-4-6')
    assert.equal(route('ask', { ...env, LYCEO_AI_FALLBACK: 'none' }).fallback, null)
  })

  test('per-task overrides, checked against the models the installed SDKs know', () => {
    const env = { LYCEO_AI_ROUTING: 'v2', LYCEO_MODEL_ASK: 'gpt-6.1-terra', LYCEO_MODEL_LESSON: 'claude-sonnet-5-5' }
    assert.equal(route('ask', env).model, 'gpt-6.1-terra')
    assert.equal(route('lesson-section', env).model, 'claude-sonnet-5-5')
    assert.throws(() => route('ask', { ...env, LYCEO_MODEL_ASK: 'gpt-7' }), ModelConfigError)
    assert.throws(() => route('ask', { LYCEO_AI_ROUTING: 'v3' }), /must be "legacy" or "v2"/)
  })

  test('a missing key is a configuration error naming the variable, never a silent switch', () => {
    assert.throws(() => requireKey('gpt-6-luna', {}), /GPT-6 Luna \(gpt-6-luna\) needs OPENAI_API_KEY/)
    assert.throws(() => requireKey('claude-sonnet-4-6', { OPENAI_API_KEY: 'x' }), /needs ANTHROPIC_API_KEY/)
    assert.doesNotThrow(() => requireKey('gpt-6-luna', { OPENAI_API_KEY: 'x' }))
  })

  test('provider options: OpenAI on its Standard tier, not stored, at its documented effort; thinking room', () => {
    assert.deepEqual(providerOptions('gpt-6.2-sol'), { openai: { serviceTier: 'default', store: false, reasoningEffort: 'medium' } })
    assert.deepEqual(providerOptions('claude-sonnet-5-5'), { anthropic: { effort: 'high' } })
    assert.equal(providerOptions('claude-sonnet-4-6'), undefined)
    assert.equal(outputRoom('gpt-6.2-sol', 8000), 20_000)
    assert.equal(outputRoom('claude-sonnet-4-6', 8000), 8000)
  })
})

describe('Ask Lyceo escalation', () => {
  const ask = (question: string, more: Partial<AskSignals> = {}) =>
    escalation({ question, history: [], strugglingSkills: [], graded: false, quote: null, ...more })

  test('quick, contextual questions stay with the quick model', () => {
    for (const q of ['What does M_X(t) mean?', 'Why only for t < 2?', 'Is the kernel width the same as sigma?', 'Can you give an example?'])
      assert.deepEqual(ask(q), { escalate: false, reasons: [] }, q)
    // A selected passage with a few formulas in it doesn't make a question about it heavy.
    assert.equal(ask('Why is this true?', { quote: 'Since $M_X(t) = \\frac{2}{2-t}$ we get $E[X] = 1/2$ and $t<2$.' }).escalate, false)
  })

  test('derivations, computations and dense math go to the stronger model', () => {
    assert.deepEqual(ask('Can you derive the variance from the MGF step by step?').reasons, ['derivation'])
    assert.deepEqual(ask('Prove that softmax weights sum to one').reasons, ['derivation'])
    assert.ok(ask('Compute E[X^2] if M(t) = 2/(2-t)').reasons.includes('math'))
    assert.ok(ask('What is $\\sum_i \\frac{\\partial L}{\\partial w_i}$ here, and $\\nabla L$?').reasons.includes('math'))
  })

  test('a student still confused after an answer, or asking the same thing again, gets the stronger model', () => {
    const history = [
      { role: 'student' as const, content: 'Why do the attention weights sum to one?' },
      { role: 'lyceo' as const, content: 'Because softmax divides by the sum.' },
    ]
    assert.deepEqual(ask('I still don’t get it', { history }).reasons, ['still-confused'])
    assert.ok(ask('Why do attention weights sum to one at all?', { history }).reasons.includes('repeated-question'))
    // Before any answer, "I don't understand" is just a question.
    assert.equal(ask('I don’t understand this', { history: [] }).escalate, false)
  })

  test('struggling skills, graded work and many-part questions are higher risk', () => {
    const answered = [
      { role: 'student' as const, content: 'What is the kernel?' },
      { role: 'lyceo' as const, content: 'It weights each sample by its distance to x.' },
    ]
    assert.ok(ask('Why does the kernel matter?', { strugglingSkills: ['LIME'], history: answered }).reasons.includes('struggling-skill'))
    assert.equal(ask('Why does the kernel matter?', { strugglingSkills: ['LIME'] }).escalate, false, 'a first why is a quick question')
    const corrected = [
      { role: 'student' as const, content: 'Are the scores symmetric?' },
      { role: 'lyceo' as const, content: 'No: queries and keys come from different projections.' },
    ]
    assert.ok(ask('So the weight matrix is symmetric, right?', { history: corrected }).reasons.includes('still-confused'))
    const followUp = [
      { role: 'student' as const, content: 'What are the weights for scores 1 and 2?' },
      { role: 'lyceo' as const, content: 'About 0.27 and 0.73.' },
    ]
    assert.equal(ask('And what happens to them if both scores go up by 5?', { history: followUp }).escalate, false, 'a follow-up is not a repeat')
    assert.ok(ask('What is the answer to problem 3?', { graded: true }).reasons.includes('graded-work'))
    assert.ok(ask('What is A? And B? And how do they relate? And C?').reasons.includes('multi-part'))
  })
})

describe('provider failures', () => {
  const rt = { task: 'ask' as const, profile: 'v2' as const, model: 'gpt-6-luna', fallback: 'claude-sonnet-4-6' }
  const env = { OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'y' }
  const apiError = (status: number) =>
    new APICallError({ message: `HTTP ${status}`, url: 'https://api.openai.com/v1/responses', requestBodyValues: {}, statusCode: status })

  test('an outage or no access moves the call to the fallback, which is recorded', async () => {
    for (const status of [500, 503, 404, 401]) {
      const tried: [string, string | undefined][] = []
      const out = await withFallback(
        rt,
        async (model, from) => {
          tried.push([model, from])
          if (model === 'gpt-6-luna') throw apiError(status)
          return 'answer'
        },
        env,
      )
      assert.deepEqual(out, { value: 'answer', model: 'claude-sonnet-4-6', fallbackFrom: 'gpt-6-luna' })
      assert.deepEqual(tried, [['gpt-6-luna', undefined], ['claude-sonnet-4-6', 'gpt-6-luna']])
    }
    assert.equal(failureOf(apiError(404)).kind, 'access')
    assert.equal(failureOf(apiError(529)).kind, 'provider')
  })

  test('configuration errors and aborts are not hidden behind a fallback, and with none set the error stands', async () => {
    await assert.rejects(withFallback(rt, async () => 'x', { ANTHROPIC_API_KEY: 'y' }), ModelConfigError)
    const abort = Object.assign(new Error('stopped'), { name: 'AbortError' })
    await assert.rejects(withFallback(rt, async () => Promise.reject(abort), env), /stopped/)
    await assert.rejects(withFallback({ ...rt, fallback: null }, async () => Promise.reject(apiError(500)), env), APICallError)
    // Lyceo's own daily limit isn't a provider failure: no second model is tried.
    const { UsageLimitError } = await import('../app/lib/server/budget')
    let tried = 0
    await assert.rejects(
      withFallback(rt, async () => {
        tried++
        throw new UsageLimitError('daily')
      }, env),
      /study limit/,
    )
    assert.equal(tried, 1)
  })

  test('a genuine primary configuration or budget refusal remains safe before-provider failure', async () => {
    let requests = 0
    await assert.rejects(withFallback(rt, async () => { requests++; return 'unused' }, {}), (err) => {
      assert.ok(err instanceof ModelConfigError)
      assert.equal(failedBeforeProvider(err), true)
      return true
    })
    assert.equal(requests, 0)
    const { UsageLimitError } = await import('../app/lib/server/budget')
    const refused = new UsageLimitError('daily')
    await assert.rejects(withFallback(rt, async () => { requests++; throw refused }, env), (err) => {
      assert.equal(err, refused)
      assert.equal(failedBeforeProvider(err), true)
      return true
    })
    assert.equal(requests, 1, 'no fallback after a primary budget refusal')
    assert.equal(failedBeforeProvider(apiError(500)), false)
    assert.equal(failedBeforeProvider(new DOMException('Stopped after dispatch', 'AbortError')), false)
  })

  test('a missing fallback key cannot turn an uncertain primary into a safe retry', async () => {
    let requests = 0
    await assert.rejects(withFallback(rt, async () => {
      requests++
      throw new Error('Primary response was lost after dispatch')
    }, { OPENAI_API_KEY: 'test-only' }), (err) => {
      assert.ok(err instanceof ModelConfigError, 'preserve the original setup error for the existing UI')
      assert.match(err.message, /ANTHROPIC_API_KEY/)
      assert.equal(failureOf(err).kind, 'config')
      assert.equal(failedBeforeProvider(err), false)
      return true
    })
    assert.equal(requests, 1)
  })

  test('a fallback budget refusal retains uncertainty and preserves the exact original error', async () => {
    const { UsageLimitError } = await import('../app/lib/server/budget')
    const refused = new UsageLimitError('daily')
    const tried: string[] = []
    await assert.rejects(withFallback(rt, async (model) => {
      tried.push(model)
      if (model === rt.model) throw new Error('Primary response was lost after dispatch')
      throw refused
    }, env), (err) => {
      assert.equal(err, refused)
      assert.equal(refused.status, 429)
      assert.equal(failureOf(err).kind, 'refused')
      assert.equal(failedBeforeProvider(err), false)
      return true
    })
    assert.deepEqual(tried, [rt.model, rt.fallback])
    // A higher-level routed call propagates the same error rather than forgetting the earlier uncertainty.
    await assert.rejects(withFallback(rt, async () => { throw refused }, env), (err) => {
      assert.equal(err, refused)
      assert.equal(failedBeforeProvider(err), false)
      return true
    })
  })
})

describe('what the OpenAI models cost', () => {
  const t = (input: number, output: number, cacheRead = 0, cacheWrite = 0) => ({ inputTokens: input, outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite })

  test('list prices per million tokens, reasoning counted as output', () => {
    assert.equal(openaiCost('gpt-6.2-sol', t(2000, 1500)), 0.019)
    assert.equal(openaiCost('gpt-6-luna', t(10_000, 1000, 4000)), 0.00154)
    assert.equal(openaiCost('gpt-6.1-terra', t(1000, 1000, 0, 2000)), 0.0085)
    assert.equal(modelCost('claude-sonnet-4-6', t(1000, 500)), 0.0105)
    assert.equal(openaiCost('gpt-7', t(1, 1)), null)
  })

  test('above 272,000 input tokens the whole request is billed at the long-context rates', () => {
    assert.equal(openaiCost('gpt-6.2-sol', t(300_000, 1000)), 1.215)
  })

  test('the reservation is a ceiling: the whole prompt at the cache-write price and every output token allowed', () => {
    const chars = 30_000
    const ceiling = estimateModelUsd('gpt-6.2-sol', chars, 20_000)
    assert.equal(ceiling, Math.round(((Math.ceil(chars / 3) + 500) * 2.5 + 20_000 * 10) / 1e6 * 1e6) / 1e6)
    assert.ok(ceiling >= openaiCost('gpt-6.2-sol', t(Math.ceil(chars / 3), 20_000))!)
    assert.equal(estimateModelUsd('claude-sonnet-4-6', 3000, 1000), Math.round((1500 * 3 + 1000 * 15)) / 1e6)
  })
})
