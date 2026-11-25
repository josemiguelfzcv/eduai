// Prices and cost accounting for the teaching benchmark. Every candidate model has a verified price row; a model
// without one cannot be called. Costs are computed from the provider's own raw usage block, never from estimates,
// and anything the code can't account for with certainty stops the run (fail closed) instead of being guessed low.
//
// Verified 2026-11-25 against the providers' pricing and model pages:
//   Anthropic  https://platform.claude.com/docs/en/about-claude/pricing
//              https://platform.claude.com/docs/en/models/haiku-5-5/overview
//   OpenAI     https://developers.openai.com/api/docs/pricing (gpt-6.2-sol, Standard tier)
//              https://developers.openai.com/api/docs/models/gpt-6.1-terra, .../gpt-6-luna (Standard tier)
// Re-verify before every paid run: run() refuses prices older than PRICING.maxAgeDays.

export type Provider = 'anthropic' | 'openai'
type Rates = {
  input: number
  output: number
  /** A cache hit (Anthropic "cache hits and refreshes", OpenAI "cached input"). */
  cacheRead: number
  /** Anthropic cache writes, by lifetime. */
  cacheWrite5m?: number
  cacheWrite1h?: number
  /** OpenAI cache writes, by lifetime. */
  cacheWrite30m?: number
  cacheWrite12h?: number
}
type Tokenizer = 'claude-legacy' | 'claude-2026' | 'openai'

export type ModelPrice = {
  provider: Provider
  name: string
  /** USD per million tokens, standard tier, global routing. */
  usdPerMTok: Rates
  /** Prices for prompts longer than a threshold, where the provider has them. */
  longContext?: { aboveInputTokens: number; usdPerMTok: Rates }
  tokenizer: Tokenizer
  /**
   * The model thinks before it answers by default, or always: its thinking tokens are billed as output and count
   * toward the output limit. (Sonnet 4.6 runs without thinking unless asked; Sonnet 5.5 thinks by default and can
   * only be lowered to between-tools thinking; Opus 5.5 always thinks; Haiku 5.5 thinks by default; the GPT-6 models
   * reason by default, at medium effort.)
   */
  reasoning: boolean
  status: string
}

export const PRICING = {
  verifiedOn: '2026-11-25',
  maxAgeDays: 14,
  sources: {
    anthropic: 'https://platform.claude.com/docs/en/about-claude/pricing',
    openai: 'https://developers.openai.com/api/docs/pricing',
  },
} as const

export const MODELS: Record<string, ModelPrice> = {
  'claude-sonnet-4-6': {
    provider: 'anthropic',
    name: 'Claude Sonnet 4.6',
    usdPerMTok: { input: 3, output: 15, cacheRead: 0.3, cacheWrite5m: 3.75, cacheWrite1h: 6 },
    tokenizer: 'claude-legacy',
    reasoning: false,
    status: 'Active (legacy). Retirement not sooner than Feb 17, 2027. The model Lyceo uses in production today.',
  },
  'claude-sonnet-5-5': {
    provider: 'anthropic',
    name: 'Claude Sonnet 5.5',
    usdPerMTok: { input: 2, output: 10, cacheRead: 0.1, cacheWrite5m: 2.5, cacheWrite1h: 4 },
    tokenizer: 'claude-2026',
    reasoning: true,
    status: 'Active (latest), released Sep 28, 2026. Adaptive thinking is on by default (default effort high); thinking tokens are billed as output and count toward max_tokens.',
  },
  'claude-opus-5-5': {
    provider: 'anthropic',
    name: 'Claude Opus 5.5',
    usdPerMTok: { input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, cacheWrite1h: 8 },
    tokenizer: 'claude-2026',
    reasoning: true,
    status: 'Active (latest), released Sep 22, 2026; retirement not sooner than Sep 22, 2027. Adaptive thinking is always on (default effort medium); thinking tokens are billed as output and count toward max_tokens. Rejects forced tool use.',
  },
  'claude-haiku-5-5': {
    provider: 'anthropic',
    name: 'Claude Haiku 5.5',
    usdPerMTok: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, cacheWrite1h: 0.2 },
    // Priced by prompt length: a prompt over 100,000 tokens (cache reads and writes included) pays these for the whole request.
    longContext: { aboveInputTokens: 100_000, usdPerMTok: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite5m: 0.625, cacheWrite1h: 1 } },
    tokenizer: 'claude-2026',
    reasoning: true,
    status: 'Active (latest), released Oct 7, 2026; retirement not sooner than Oct 7, 2027. Adaptive thinking is on by default (default effort medium); thinking tokens are billed as output and count toward max_tokens. Rejects temperature, top_p and top_k.',
  },
  'gpt-6.2-sol': {
    provider: 'openai',
    name: 'GPT-6.2 Sol',
    usdPerMTok: { input: 2, output: 10, cacheRead: 0.1, cacheWrite30m: 2.5, cacheWrite12h: 5 },
    longContext: {
      aboveInputTokens: 272_000,
      usdPerMTok: { input: 4, output: 15, cacheRead: 0.2, cacheWrite30m: 5, cacheWrite12h: 10 },
    },
    tokenizer: 'openai',
    reasoning: true,
    status: 'Active, released Nov 17, 2026. Always reasons; reasoning tokens are billed as output.',
  },
  'gpt-6.1-terra': {
    provider: 'openai',
    name: 'GPT-6.1 Terra',
    usdPerMTok: { input: 1, output: 5, cacheRead: 0.05, cacheWrite30m: 1.25, cacheWrite12h: 2.5 },
    // Above 272K input tokens: 2x input and cache rates, 1.5x output, for the whole request.
    longContext: { aboveInputTokens: 272_000, usdPerMTok: { input: 2, output: 7.5, cacheRead: 0.1, cacheWrite30m: 2.5, cacheWrite12h: 5 } },
    tokenizer: 'openai',
    reasoning: true,
    status: 'Active; default snapshot gpt-6.1-terra. reasoning.effort none to max, default medium; reasoning tokens are billed as output.',
  },
  'gpt-6-luna': {
    provider: 'openai',
    name: 'GPT-6 Luna',
    // The page lists one cache-write price, the 30-minute one (1.25x input); the 12-hour one follows Sol and Terra
    // (2.5x). This harness can only cause 30-minute writes.
    usdPerMTok: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite30m: 0.125, cacheWrite12h: 0.25 },
    longContext: { aboveInputTokens: 272_000, usdPerMTok: { input: 0.2, output: 0.75, cacheRead: 0.02, cacheWrite30m: 0.25, cacheWrite12h: 0.5 } },
    tokenizer: 'openai',
    reasoning: true,
    status: 'Active; default snapshot gpt-6-luna. reasoning.effort none to max, default medium; reasoning tokens are billed as output.',
  },
}

/** Lyceo's production model: measured once, with today's teaching architecture (A), as the baseline. */
export const PRODUCTION_MODEL = 'claude-sonnet-4-6'
/** The model held fixed while the teaching architecture varies (phase "conditions"). */
export const FIXED_MODEL = 'claude-sonnet-5-5'
/** The models compared with the best architecture (phase "models"), in the order they are made. */
export const COMPARED = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'] as const
/** Every model the benchmark may call: what the free model check and the smoke test cover by default. */
export const CANDIDATES = [PRODUCTION_MODEL, ...COMPARED] as const

// Characters per token and tokens per page image, for budgets only (real costs always come from usage). "worst" is
// the low end of characters per token (math-heavy text), so a reservation is an upper bound. Claude 4.7 and later
// count about 30% more tokens for the same text than Sonnet 4.6. Images are rendered at most 1400 px on the long
// edge; Claude bills about width x height / 750 tokens; OpenAI's image accounting is not documented per model here,
// so its worst case is set high.
const TOKENS: Record<Tokenizer, { charsPerToken: { expected: number; worst: number }; imageTokens: { expected: number; worst: number } }> = {
  'claude-legacy': { charsPerToken: { expected: 3.6, worst: 2.0 }, imageTokens: { expected: 1600, worst: 2000 } },
  'claude-2026': { charsPerToken: { expected: 2.8, worst: 1.5 }, imageTokens: { expected: 2000, worst: 4000 } },
  openai: { charsPerToken: { expected: 3.8, worst: 2.0 }, imageTokens: { expected: 1500, worst: 8000 } },
}
/** Tokens a request carries besides its text: message framing, and the schema of a structured answer. */
const OVERHEAD_TOKENS = { expected: 600, worst: 1500 }
/** US-only routing costs 1.1x on Claude 4.6 and later; budgets assume it could apply. */
const ANTHROPIC_GEO_WORST = 1.1

export class UnknownModelError extends Error {}
export class StalePricingError extends Error {}
/** The provider's usage can't be priced with certainty. The ledger charges the worst case and the run stops. */
export class UnmeasuredUsageError extends Error {}

export function priceOf(model: string): ModelPrice {
  const p = MODELS[model]
  if (!p) throw new UnknownModelError(`No verified price for "${model}". Add it to bench/teach/pricing.ts with its source.`)
  return p
}

/** Refuses prices older than the allowed age, so a paid run always uses prices checked recently. */
export function assertPricingFresh(now = new Date()) {
  const ageDays = (now.getTime() - Date.parse(`${PRICING.verifiedOn}T00:00:00Z`)) / 86_400_000
  if (ageDays > PRICING.maxAgeDays)
    throw new StalePricingError(
      `Prices were last verified on ${PRICING.verifiedOn} (${Math.floor(ageDays)} days ago). Check them against ${PRICING.sources.anthropic} and ${PRICING.sources.openai}, update pricing.ts, then run again.`,
    )
}

function ratesFor(p: ModelPrice, inputTokens: number) {
  return p.longContext && inputTokens > p.longContext.aboveInputTokens ? p.longContext.usdPerMTok : p.usdPerMTok
}

export type CallSize = { promptChars: number; images: number; maxOutputTokens: number }

/** Input tokens a request could have at most, or is expected to have. */
export function inputTokens(model: string, size: Omit<CallSize, 'maxOutputTokens'>, which: 'expected' | 'worst') {
  const t = TOKENS[priceOf(model).tokenizer]
  return Math.ceil(size.promptChars / t.charsPerToken[which]) + size.images * t.imageTokens[which] + OVERHEAD_TOKENS[which]
}

/**
 * The output limit a call is sent with. A reasoning model's reasoning counts toward its output limit, so with the
 * limit a condition sets for a visible answer it could run out of room before it writes as much as a Claude model may.
 * Reasoning models get the condition's limit for the answer plus as much again and 4,000 tokens for reasoning; an
 * answer longer than the condition allows is flagged in the report.
 */
export function outputRoom(model: string, limit: number) {
  return priceOf(model).reasoning ? 2 * limit + 4000 : limit
}

/**
 * The most a call can cost: every input token at the most expensive way it can be billed, and every output token
 * the call allows (reasoning included, since it counts toward the output limit).
 */
export function worstCaseUsd(model: string, size: CallSize) {
  const p = priceOf(model)
  const input = inputTokens(model, size, 'worst')
  const r = ratesFor(p, input)
  // OpenAI may write prompt caches on its own, billed above plain input; Claude writes none unless asked.
  const inRate = p.provider === 'openai' ? Math.max(r.input, r.cacheWrite30m ?? r.input) : r.input
  const geo = p.provider === 'anthropic' ? ANTHROPIC_GEO_WORST : 1
  return ((input * inRate + size.maxOutputTokens * r.output) / 1e6) * geo
}

/** A planning estimate (not a bound): expected input, and the output a call usually writes. */
export function expectedUsd(model: string, size: Omit<CallSize, 'maxOutputTokens'> & { outputTokens: number }) {
  const p = priceOf(model)
  const input = inputTokens(model, size, 'expected')
  const r = ratesFor(p, input)
  const outScale = p.tokenizer === 'claude-2026' ? 1.3 : 1
  return (input * r.input + size.outputTokens * outScale * r.output) / 1e6
}

export type TokenCount = { input: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number }
export type Priced = {
  usd: number
  tokens: TokenCount
  /** How each part was priced, for the report. */
  notes: string[]
  /** Set when the usage is priced but something about it means the run must stop after it is recorded. */
  stop?: string
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined)
const round = (n: number) => Math.round(n * 1e8) / 1e8

/**
 * Prices a Claude Messages API usage block. Charges: plain input, cache reads, cache writes by lifetime (an
 * unknown lifetime is charged at the 1-hour rate), and output tokens, which include any thinking tokens.
 */
export function anthropicCost(
  model: string,
  rawUsage: unknown,
  ctx: { responseModel?: string; maxOutputTokens: number },
): Priced {
  const p = priceOf(model)
  if (p.provider !== 'anthropic') throw new UnmeasuredUsageError(`${model} is not a Claude model`)
  const u = obj(rawUsage)
  const input = num(u?.input_tokens)
  const output = num(u?.output_tokens)
  if (!u || input === undefined || output === undefined)
    throw new UnmeasuredUsageError(`${model}: the response has no usable usage block`)
  if (ctx.responseModel && ctx.responseModel !== model && !ctx.responseModel.startsWith(`${model}-`))
    throw new UnmeasuredUsageError(`${model}: the response came from "${ctx.responseModel}"`)
  const iterations = Array.isArray(u.iterations) ? u.iterations.map(obj) : []
  for (const it of iterations)
    if (it?.type !== 'message' || (typeof it.model === 'string' && it.model !== model))
      throw new UnmeasuredUsageError(`${model}: part of the answer was a "${String(it?.type)}" step${it?.model ? ` on ${String(it.model)}` : ''}`)
  if (u.service_tier != null && u.service_tier !== 'standard')
    throw new UnmeasuredUsageError(`${model}: served on the "${String(u.service_tier)}" tier, not standard`)
  const tools = obj(u.server_tool_use)
  if (tools && Object.values(tools).some((v) => (num(v) ?? 0) > 0))
    throw new UnmeasuredUsageError(`${model}: server tools were used, which are billed separately`)
  let geo = 1
  if (u.inference_geo != null && u.inference_geo !== 'global') {
    if (u.inference_geo === 'us') geo = 1.1
    else throw new UnmeasuredUsageError(`${model}: unknown inference_geo "${String(u.inference_geo)}"`)
  }
  const notes: string[] = []
  const cacheRead = num(u.cache_read_input_tokens) ?? 0
  const cacheWrite = num(u.cache_creation_input_tokens) ?? 0
  const r = ratesFor(p, input + cacheRead + cacheWrite)
  let writeUsd = 0
  if (cacheWrite > 0) {
    const split = obj(u.cache_creation)
    const w5 = num(split?.ephemeral_5m_input_tokens)
    const w1 = num(split?.ephemeral_1h_input_tokens)
    if (w5 !== undefined && w1 !== undefined && w5 + w1 === cacheWrite)
      writeUsd = w5 * r.cacheWrite5m! + w1 * r.cacheWrite1h!
    else {
      writeUsd = cacheWrite * r.cacheWrite1h!
      notes.push('cache writes without a lifetime split were charged at the 1-hour rate')
    }
  }
  if (geo !== 1) notes.push('US-only routing: 1.1x')
  const thinking = num(obj(u.output_tokens_details)?.thinking_tokens) ?? 0
  const usd = round(((input * r.input + cacheRead * r.cacheRead + writeUsd + output * r.output) / 1e6) * geo)
  return {
    usd,
    tokens: { input, cacheRead, cacheWrite, output, reasoning: thinking },
    notes,
    stop:
      output > ctx.maxOutputTokens
        ? `${model} reported ${output} output tokens, above the ${ctx.maxOutputTokens} allowed`
        : undefined,
  }
}

/**
 * Prices an OpenAI Responses API usage block. Input tokens are each billed once: as a cache hit, a cache write
 * (30-minute lifetime, the only one this harness can cause) or plain input. Output tokens include reasoning tokens.
 * The response must say it was served on the Standard tier ("default").
 */
export function openaiCost(
  model: string,
  rawUsage: unknown,
  ctx: { serviceTier: unknown; responseModel?: string; maxOutputTokens: number },
): Priced {
  const p = priceOf(model)
  if (p.provider !== 'openai') throw new UnmeasuredUsageError(`${model} is not an OpenAI model`)
  const u = obj(rawUsage)
  const input = num(u?.input_tokens)
  const output = num(u?.output_tokens)
  if (!u || input === undefined || output === undefined)
    throw new UnmeasuredUsageError(`${model}: the response has no usable usage block`)
  if (ctx.serviceTier !== 'default')
    throw new UnmeasuredUsageError(`${model}: served on the "${String(ctx.serviceTier ?? 'unknown')}" tier, not Standard`)
  if (ctx.responseModel && ctx.responseModel !== model && !ctx.responseModel.startsWith(`${model}-`))
    throw new UnmeasuredUsageError(`${model}: the response came from "${ctx.responseModel}"`)
  const notes: string[] = []
  const r = ratesFor(p, input)
  const inDetails = obj(u.input_tokens_details)
  const outDetails = obj(u.output_tokens_details)
  const cacheRead = num(inDetails?.cached_tokens) ?? 0
  const reportedWrites = num(inDetails?.cache_write_tokens)
  const reasoning = num(outDetails?.reasoning_tokens) ?? 0
  let cacheWrite: number
  if (reportedWrites === undefined) {
    // Not reported: every uncached input token is charged as a cache write, the dearer of the two.
    cacheWrite = Math.max(0, input - cacheRead)
    notes.push('cache writes were not reported, so all uncached input was charged at the cache-write rate')
  } else cacheWrite = reportedWrites
  if (cacheRead + cacheWrite > input) notes.push('cached plus written tokens exceed the input; each was charged in full')
  const plain = Math.max(0, input - cacheRead - cacheWrite)
  const usd = round((plain * r.input + cacheRead * r.cacheRead + cacheWrite * r.cacheWrite30m! + output * r.output) / 1e6)
  let stop: string | undefined
  if (reasoning > output) stop = `${model} reported more reasoning tokens (${reasoning}) than output tokens (${output})`
  else if (output > ctx.maxOutputTokens)
    stop = `${model} reported ${output} output tokens, above the ${ctx.maxOutputTokens} allowed`
  return { usd, tokens: { input: plain, cacheRead, cacheWrite, output, reasoning }, notes, stop }
}
