import { createAnthropic } from '@ai-sdk/anthropic'
import { createOpenAI } from '@ai-sdk/openai'
import { APICallError, generateText, NoObjectGeneratedError, Output, type LanguageModel, type ModelMessage } from 'ai'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { Ledger } from './ledger'
import { anthropicCost, openaiCost, outputRoom, priceOf, UnmeasuredUsageError, worstCaseUsd, type Priced, type TokenCount } from './pricing'

// One model call with its accounting: reserve the worst case, call with the SDK's own retries turned off (so no
// attempt goes unrecorded), price the provider's raw usage, settle. Retries happen here, each one reserved and
// settled on its own. The call's finish reason is reported as the provider gave it; a cut-off answer is never
// passed on as complete.

export type Step = 'smoke' | 'transcribe' | 'outline' | 'section' | 'explanation' | 'verify' | 'ask'

export type ModelRequest = {
  callId: string
  step: Step
  model: string
  system: string
  prompt?: string
  messages?: ModelMessage[]
  /** Page images in the request, for the worst-case reservation. */
  images?: number
  maxOutputTokens: number
  schema?: z.ZodType
  /**
   * OpenAI's prompt cache for this call (GPT-5.6 and later). Unset: the provider's own caching, as every benchmark
   * so far was run. "none": nothing is cached. "system": only the system message is, as one prefix marked with a
   * breakpoint. As in the app (app/lib/server/prompt-cache.ts).
   */
  promptCache?: 'none' | 'system'
}

export type CallStatus = 'ok' | 'truncated' | 'invalid-output' | 'failed'
export type CallRecord = {
  callId: string
  step: Step
  model: string
  attempt: number
  status: CallStatus | 'error-response' | 'no-response' | 'unmeasured' | 'over-reserve'
  finishReason?: string
  rawFinishReason?: string
  tokens?: TokenCount
  costUsd: number | null
  worstUsd: number
  latencyMs: number
  notes: string[]
  error?: string
  /** A reasoning model's visible answer was longer than its condition allows (see outputRoom). */
  overLimit?: { visible: number; limit: number }
}
export type CallResult = {
  callId: string
  status: CallStatus
  finishReason?: string
  text: string
  object?: unknown
  /** Charged across every attempt (real costs, or worst cases where a cost couldn't be measured). */
  chargedUsd: number
  attempts: number
  error?: string
}

/** Something happened that the accounting can't cover; the whole run stops. */
export class StopRunError extends Error {}

export type CallContext = {
  ledger: Ledger
  modelFor: (id: string) => LanguageModel
  record: (r: CallRecord) => void
  sleep?: (ms: number) => Promise<void>
  /** Attempts per call, counting the first. */
  attempts?: number
  timeoutMs?: number
}

const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504, 529])

/** Provider clients with the SDK's retries off. `fetch` lets the dry run answer in place of the real APIs. */
export function modelClients(opts: { anthropicKey?: string; openaiKey?: string; fetch?: typeof fetch }) {
  const anthropic = createAnthropic({ apiKey: opts.anthropicKey ?? 'missing', fetch: opts.fetch })
  const openai = createOpenAI({ apiKey: opts.openaiKey ?? 'missing', fetch: opts.fetch })
  return (id: string): LanguageModel => (priceOf(id).provider === 'anthropic' ? anthropic(id) : openai.responses(id))
}

/**
 * Thinking effort, set explicitly so it is part of every sample's fingerprint and can't drift with a provider's
 * default. Each is the provider's documented default for that model, so no model is tuned up or down for this
 * comparison (the same word means different amounts of thinking on different models anyway); Sonnet 4.6 gets none,
 * as Lyceo sends none today. Every thinking model also gets the same extra output room (outputRoom), and the cost
 * of its thinking is counted in full.
 */
export const EFFORT: Record<string, 'low' | 'medium' | 'high'> = {
  'claude-sonnet-5-5': 'high',
  'claude-opus-5-5': 'medium',
  'claude-haiku-5-5': 'medium',
  'gpt-6.2-sol': 'medium',
  'gpt-6.1-terra': 'medium',
  'gpt-6-luna': 'medium',
}

/** Request options per provider: Standard tier and no stored responses on OpenAI, so materials stay private. */
function providerOptions(model: string) {
  if (priceOf(model).provider === 'openai')
    return { openai: { serviceTier: 'default', store: false, ...(EFFORT[model] ? { reasoningEffort: EFFORT[model] } : {}) } }
  return EFFORT[model] ? { anthropic: { effort: EFFORT[model] } } : undefined
}

/** The provider options with its own caching turned off, for a call that asks for it (OpenAI only). */
function withPromptCache(options: ReturnType<typeof providerOptions>, promptCache: ModelRequest['promptCache']) {
  if (!promptCache || !options || !('openai' in options)) return options
  return { ...options, openai: { ...options.openai, promptCacheOptions: { mode: 'explicit' } } }
}

const ATTEMPTS = 3
/** Characters per token of written English, generous, to tell how much of an output was the visible answer. */
const VISIBLE_CHARS_PER_TOKEN = 3

/**
 * Everything about how a model is called that could change what it writes: the model, the provider options, the
 * output room it gets for a given limit, the retries, and the SDK packages that build the requests. Part of every
 * sample's fingerprint (fingerprint.ts).
 */
export function generationSettings(model: string) {
  const sdk = (name: string) => {
    try {
      return (JSON.parse(readFileSync(join(process.cwd(), 'node_modules', name, 'package.json'), 'utf8')) as { version: string }).version
    } catch {
      return 'unknown'
    }
  }
  return {
    model,
    provider: priceOf(model).provider,
    providerOptions: providerOptions(model) ?? null,
    outputRoom: [1000, 5000, 8000].map((limit) => outputRoom(model, limit)),
    sdkRetries: 0,
    attempts: ATTEMPTS,
    temperature: 'provider default',
    sdk: { ai: sdk('ai'), anthropic: sdk('@ai-sdk/anthropic'), openai: sdk('@ai-sdk/openai') },
  }
}

type SdkResult = {
  text: string
  finishReason: string
  rawFinishReason?: string
  usage: { raw?: unknown }
  response?: { modelId?: string; body?: unknown }
  providerMetadata?: Record<string, Record<string, unknown> | undefined>
}

function price(model: string, maxOutputTokens: number, result: Pick<SdkResult, 'usage' | 'response' | 'providerMetadata'>): Priced {
  const responseModel = result.response?.modelId
  const body = result.response?.body && typeof result.response.body === 'object' ? (result.response.body as Record<string, unknown>) : undefined
  return priceOf(model).provider === 'anthropic'
    ? anthropicCost(model, result.usage.raw, { responseModel, maxOutputTokens })
    : openaiCost(model, result.usage.raw, {
        // An answer that didn't fit its schema comes back without provider metadata, but with the raw response,
        // which names the tier it was served on. Without either, the call can't be priced and the run stops.
        serviceTier: result.providerMetadata?.openai?.serviceTier ?? body?.service_tier,
        responseModel,
        maxOutputTokens,
      })
}

export function schemaChars(schema: z.ZodType) {
  try {
    return JSON.stringify(z.toJSONSchema(schema)).length
  } catch {
    return 8000
  }
}

export async function callModel(req: ModelRequest, ctx: CallContext): Promise<CallResult> {
  const maxAttempts = ctx.attempts ?? ATTEMPTS
  const sleep = ctx.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  const room = outputRoom(req.model, req.maxOutputTokens)
  const size = {
    promptChars:
      req.system.length +
      (req.prompt?.length ?? 0) +
      (req.messages ?? []).reduce(
        (n, m) =>
          n +
          (typeof m.content === 'string'
            ? m.content.length
            : m.content.reduce((k, part) => k + ('text' in part && typeof part.text === 'string' ? part.text.length : 0), 0)),
        0,
      ),
    images: req.images ?? 0,
    maxOutputTokens: room,
  }
  // A structured answer sends its JSON schema along with the prompt, so the schema counts toward the worst case.
  if (req.schema) size.promptChars += schemaChars(req.schema)
  let charged = 0
  let lastError = ''
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const worstUsd = worstCaseUsd(req.model, size)
    const reservation = ctx.ledger.reserve({ callId: req.callId, attempt, model: req.model, step: req.step, worstUsd })
    const started = Date.now()
    const base = { callId: req.callId, step: req.step, model: req.model, attempt, worstUsd }
    let result: SdkResult & { output?: unknown }
    try {
      result = (await generateText({
        model: ctx.modelFor(req.model),
        system:
          req.promptCache === 'system' && priceOf(req.model).provider === 'openai'
            ? { role: 'system' as const, content: req.system, providerOptions: { openai: { promptCacheBreakpoint: { mode: 'explicit' } } } }
            : req.system,
        ...(req.messages ? { messages: req.messages } : { prompt: req.prompt ?? '' }),
        maxOutputTokens: room,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(ctx.timeoutMs ?? 10 * 60_000),
        providerOptions: withPromptCache(providerOptions(req.model), req.promptCache) as never,
        ...(req.schema ? { output: Output.object({ schema: req.schema }) } : {}),
      })) as unknown as SdkResult & { output?: unknown }
    } catch (err) {
      const latencyMs = Date.now() - started
      if (NoObjectGeneratedError.isInstance(err)) {
        // The call finished but its answer wasn't valid JSON for the schema: the tokens were billed.
        return settleFinished(req, room, ctx, base, reservation, latencyMs, charged, {
          text: err.text ?? '',
          finishReason: err.finishReason ?? 'unknown',
          usage: (err.usage ?? {}) as { raw?: unknown },
          response: err.response as SdkResult['response'],
          providerMetadata: undefined,
          invalid: true,
        })
      }
      if (APICallError.isInstance(err) && typeof err.statusCode === 'number') {
        // An error response: the provider didn't generate anything, and error responses aren't billed.
        const entry = ctx.ledger.settle(reservation, {
          status: 'error-response',
          costUsd: 0,
          note: `HTTP ${err.statusCode}`,
        })
        charged += entry.chargedUsd
        lastError = `HTTP ${err.statusCode}: ${err.message.slice(0, 300)}`
        ctx.record({ ...base, status: 'error-response', costUsd: 0, latencyMs, notes: [], error: lastError })
        if ((RETRYABLE.has(err.statusCode) || err.isRetryable) && attempt < maxAttempts) {
          await sleep(5000 * 4 ** (attempt - 1))
          continue
        }
        return { callId: req.callId, status: 'failed', text: '', chargedUsd: charged, attempts: attempt, error: lastError }
      }
      // No response at all (network, timeout): the request may have been processed, so the worst case is charged.
      const entry = ctx.ledger.settle(reservation, {
        status: 'no-response',
        costUsd: null,
        note: 'no response; charged at the worst case',
      })
      charged += entry.chargedUsd
      lastError = err instanceof Error ? err.message.slice(0, 300) : String(err)
      ctx.record({ ...base, status: 'no-response', costUsd: null, latencyMs, notes: ['charged at the worst case'], error: lastError })
      if (attempt < maxAttempts) {
        await sleep(5000 * 4 ** (attempt - 1))
        continue
      }
      return { callId: req.callId, status: 'failed', text: '', chargedUsd: charged, attempts: attempt, error: lastError }
    }
    let object: unknown
    let invalid = false
    if (req.schema) {
      try {
        object = result.output
      } catch (err) {
        if (!NoObjectGeneratedError.isInstance(err)) throw err
        invalid = true
      }
    }
    // The SDK's result keeps its fields behind getters, so they are read one by one (a spread would drop them).
    return settleFinished(req, room, ctx, base, reservation, Date.now() - started, charged, {
      text: result.text,
      finishReason: result.finishReason,
      rawFinishReason: result.rawFinishReason,
      usage: result.usage,
      response: result.response,
      providerMetadata: result.providerMetadata,
      invalid,
      object,
    })
  }
  return { callId: req.callId, status: 'failed', text: '', chargedUsd: charged, attempts: maxAttempts, error: lastError }
}

function settleFinished(
  req: ModelRequest,
  room: number,
  ctx: CallContext,
  base: Omit<CallRecord, 'status' | 'costUsd' | 'latencyMs' | 'notes'>,
  reservation: ReturnType<Ledger['reserve']>,
  latencyMs: number,
  chargedBefore: number,
  result: SdkResult & { invalid?: boolean; object?: unknown },
): CallResult {
  let priced: Priced
  try {
    priced = price(req.model, room, result)
  } catch (err) {
    if (!(err instanceof UnmeasuredUsageError)) throw err
    ctx.ledger.settle(reservation, { status: 'unmeasured', costUsd: null, note: err.message })
    ctx.record({ ...base, status: 'unmeasured', costUsd: null, latencyMs, notes: [err.message], finishReason: result.finishReason })
    throw new StopRunError(`Stopped: ${err.message}. It was charged at its worst case.`)
  }
  if (priced.usd > reservation.worstUsd + 1e-9) {
    // The reservation was meant to be an upper bound. If a real cost passed it, the bound is wrong somewhere, and
    // the cap can no longer be trusted to hold: charge the real cost and stop.
    const note = `real cost USD ${priced.usd.toFixed(6)} exceeded its reserved worst case USD ${reservation.worstUsd.toFixed(6)}`
    ctx.ledger.settle(reservation, { status: 'over-reserve', costUsd: priced.usd, note })
    ctx.record({ ...base, status: 'over-reserve', finishReason: result.finishReason, tokens: priced.tokens, costUsd: priced.usd, latencyMs, notes: [note] })
    throw new StopRunError(`Stopped: ${note}.`)
  }
  const finishReason = result.finishReason
  const status: CallStatus =
    finishReason === 'length' ? 'truncated' : result.invalid ? 'invalid-output' : finishReason === 'stop' ? 'ok' : 'failed'
  // Thinking that isn't reported on its own (Claude reports one output count) is estimated out by the answer's length.
  const visible =
    priced.tokens.reasoning > 0 || !priceOf(req.model).reasoning
      ? priced.tokens.output - priced.tokens.reasoning
      : Math.min(priced.tokens.output, Math.ceil(result.text.length / VISIBLE_CHARS_PER_TOKEN))
  const overLimit = room > req.maxOutputTokens && visible > req.maxOutputTokens ? { visible, limit: req.maxOutputTokens } : undefined
  const notes = [...priced.notes, ...(overLimit ? [`visible answer of ${visible} tokens, above the ${req.maxOutputTokens} its condition allows`] : [])]
  const entry = ctx.ledger.settle(reservation, {
    status,
    costUsd: Math.max(priced.usd, 0),
    note: [...notes, priced.stop].filter(Boolean).join('; ') || undefined,
  })
  ctx.record({
    ...base,
    status,
    finishReason,
    rawFinishReason: result.rawFinishReason,
    tokens: priced.tokens,
    costUsd: priced.usd,
    latencyMs,
    notes,
    ...(overLimit ? { overLimit } : {}),
  })
  if (priced.stop) throw new StopRunError(`Stopped: ${priced.stop}.`)
  return {
    callId: req.callId,
    status,
    finishReason,
    text: result.text,
    object: result.object,
    chargedUsd: chargedBefore + entry.chargedUsd,
    attempts: base.attempt,
  }
}

/**
 * Checks that each model exists and is open to these keys, with the providers' model-metadata endpoints, which
 * generate nothing and cost nothing.
 */
export async function checkModels(
  models: string[],
  keys: { anthropicKey?: string; openaiKey?: string },
  fetcher: typeof fetch = fetch,
) {
  const results: { model: string; available: boolean; detail: string }[] = []
  for (const model of models) {
    const provider = priceOf(model).provider
    const key = provider === 'anthropic' ? keys.anthropicKey : keys.openaiKey
    if (!key) {
      results.push({ model, available: false, detail: `no ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY'}` })
      continue
    }
    const res = await fetcher(
      provider === 'anthropic'
        ? `https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`
        : `https://api.openai.com/v1/models/${encodeURIComponent(model)}`,
      {
        headers:
          provider === 'anthropic'
            ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
            : { Authorization: `Bearer ${key}` },
      },
    ).catch((e: unknown) => ({ ok: false, status: 0, statusText: String(e) }) as Response)
    results.push({ model, available: res.ok, detail: res.ok ? 'available' : `HTTP ${res.status} ${res.statusText}`.trim() })
  }
  return results
}
