import 'server-only'
import { createHash } from 'node:crypto'
import { currentUsageContext, type UsageContext } from './usage-context'

/**
 * Usage and cost of every paid AI call, written as one JSON line per call to the server logs
 * (search the Vercel logs for "ai_usage"). Where the trusted server connection is configured (staging), the
 * authoritative record and the daily limits are in Postgres too: see budget.ts.
 *
 * List prices in USD: Claude, voice and transcription checked 2026-11-22; the OpenAI GPT-6 models added 2026-11-27
 * from the table the teaching benchmark verified (bench/teach/pricing.ts). Checked again on 2026-11-29 against the
 * providers' own pages (OpenAI's pricing page and its gpt-6-luna and gpt-6.1-terra model pages; Anthropic's Sonnet
 * 4.6 page): unchanged. Update them here when a provider changes its prices, and change PRICE_VERSION so stored
 * records say which table priced them.
 */
export const PRICE_VERSION = '2026-11-27'

export const CLAUDE_PER_MTOK: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> =
  {
    'claude-sonnet-4-6': { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
    'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
    // Haiku 5.5 is priced by prompt length; these are the rates for prompts up to 100,000 tokens.
    'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
    'claude-haiku-4-5': { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 },
  }
const HAIKU_55_LONG = { input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 }

/**
 * OpenAI models, Standard tier (Lyceo sends serviceTier "default"). Reasoning tokens are billed as output and are
 * included in the output count. cacheWrite is the 30-minute prompt-cache write price, the only kind Lyceo can cause.
 * Above 272,000 input tokens a whole request is billed at 2x input and cache rates and 1.5x output; Lyceo's prompts
 * stay far below that, and the rule is applied anyway.
 */
export const OPENAI_PER_MTOK: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> =
  {
    'gpt-6.2-sol': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
    'gpt-6.1-terra': { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.05 },
    'gpt-6-luna': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  }
const OPENAI_LONG_PROMPT = 272_000

/** ElevenLabs, per 1,000 characters. */
export const VOICE_PER_1K_CHARS: Record<string, number> = {
  eleven_multilingual_v2: 0.08,
  eleven_v3: 0.08,
  eleven_flash_v2_5: 0.04,
  eleven_turbo_v2_5: 0.04,
}

/** OpenAI transcription, per minute of audio. */
export const TRANSCRIPTION_PER_MIN: Record<string, number> = {
  'whisper-1': 0.006,
  'gpt-transcribe': 0.0045,
}

export type TokenCounts = {
  /** Input tokens that were neither read from nor written to the prompt cache. */
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
}

export type UsageEvent = UsageContext & {
  task: string
  provider: 'anthropic' | 'elevenlabs' | 'openai'
  model: string
  latencyMs: number
  ok: boolean
  tokens?: TokenCounts
  characters?: number
  seconds?: number
  /** True when the result came from our own cache and cost nothing. */
  cached?: boolean
  /** Why the model stopped, as the SDK reports it ("stop" when the answer is complete, "length" when cut off). */
  finishReason?: string
  /** The Supabase user id. Only a short one-way hash of it is logged. */
  userId?: string | null
  /** This call was made on the fallback model because the configured one failed (its id). */
  fallbackFrom?: string
  /** The technical depth a lesson or Ask Lyceo call was made at (low, medium or high). Never any student content. */
  depth?: 'low' | 'medium' | 'high'
  /** This call was escalated to a stronger model from this one, after its answer failed Lyceo's checks. */
  escalatedFrom?: string
}

export type UsageRecord = Omit<UsageEvent, 'userId'> & {
  user: string | null
  costUsd: number | null
  /** Unknown is not free; the budget retains its conservative reservation until reconciliation. */
  costStatus: 'known' | 'unknown'
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

export function claudeCost(model: string, t: TokenCounts): number | null {
  const base = CLAUDE_PER_MTOK[model]
  if (!base) return null
  const prompt = t.inputTokens + t.cacheReadTokens + t.cacheWriteTokens
  const p = model === 'claude-haiku-5-5' && prompt > 100_000 ? HAIKU_55_LONG : base
  return round6(
    (t.inputTokens * p.input +
      t.outputTokens * p.output +
      t.cacheWriteTokens * p.cacheWrite +
      t.cacheReadTokens * p.cacheRead) /
      1e6,
  )
}

export function openaiCost(model: string, t: TokenCounts): number | null {
  const p = OPENAI_PER_MTOK[model]
  if (!p) return null
  const long = t.inputTokens + t.cacheReadTokens + t.cacheWriteTokens > OPENAI_LONG_PROMPT
  const inScale = long ? 2 : 1
  const outScale = long ? 1.5 : 1
  return round6(
    (inScale * (t.inputTokens * p.input + t.cacheWriteTokens * p.cacheWrite + t.cacheReadTokens * p.cacheRead) +
      outScale * t.outputTokens * p.output) /
      1e6,
  )
}

/** The cost of a language-model call on either provider, or null when its price isn't known. */
export function modelCost(model: string, t: TokenCounts): number | null {
  return OPENAI_PER_MTOK[model] ? openaiCost(model, t) : claudeCost(model, t)
}

export function voiceCost(model: string, characters: number): number | null {
  const rate = VOICE_PER_1K_CHARS[model]
  return rate === undefined ? null : round6((characters / 1000) * rate)
}

export function transcriptionCost(model: string, seconds: number): number | null {
  const rate = TRANSCRIPTION_PER_MIN[model]
  return rate === undefined ? null : round6((seconds / 60) * rate)
}

/** Token counts from an AI SDK result's `usage`, split into the parts that are priced differently. */
export function tokensFromSdk(usage: {
  inputTokens?: number
  outputTokens?: number
  inputTokenDetails?: { noCacheTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number }
}): TokenCounts | undefined {
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  // Some SDK errors/results have missing usage. Never turn missing counters into a measured zero-cost call.
  if (!usage || !count(usage.outputTokens)) return undefined
  if (!count(usage.inputTokens) && !count(usage.inputTokenDetails?.noCacheTokens)) return undefined
  const cacheReadTokens = usage.inputTokenDetails?.cacheReadTokens ?? 0
  const cacheWriteTokens = usage.inputTokenDetails?.cacheWriteTokens ?? 0
  if (!count(cacheReadTokens) || !count(cacheWriteTokens)) return undefined
  const inputTokens =
    usage.inputTokenDetails?.noCacheTokens ?? Math.max(0, (usage.inputTokens ?? 0) - cacheReadTokens - cacheWriteTokens)
  if (!count(inputTokens)) return undefined
  return { inputTokens, outputTokens: usage.outputTokens, cacheReadTokens, cacheWriteTokens }
}

/** A stable, non-reversible tag so costs can be grouped per student without logging who they are. */
export function userTag(userId: string | null | undefined) {
  if (!userId) return null
  return createHash('sha256').update(`lyceo-usage:${userId}`).digest('hex').slice(0, 12)
}

function costOf(e: UsageEvent): number | null {
  if (e.cached) return 0
  if (e.provider === 'anthropic') return e.tokens ? claudeCost(e.model, e.tokens) : null
  if (e.provider === 'elevenlabs') return e.characters === undefined ? null : voiceCost(e.model, e.characters)
  if (e.tokens) return openaiCost(e.model, e.tokens)
  return e.seconds === undefined ? null : transcriptionCost(e.model, e.seconds)
}

type Listener = (record: UsageRecord) => void
const listeners = new Set<Listener>()

/** Receive every usage record in this process (used by the model benchmark and the tests). */
export function onUsage(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function recordUsage(event: UsageEvent): UsageRecord {
  const { userId, ...rest } = event
  const costUsd = costOf(event)
  const record: UsageRecord = { ...currentUsageContext(), ...rest, user: userTag(userId), costUsd, costStatus: costUsd === null ? 'unknown' : 'known' }
  if (process.env.LYCEO_USAGE_LOG !== 'off') console.log(JSON.stringify({ event: 'ai_usage', ...record }))
  for (const listener of listeners) listener(record)
  return record
}
