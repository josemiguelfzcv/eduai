import 'server-only'
import { HttpError } from './auth'
import { pgCode, trustedDb } from './trusted-db'
import { randomUUID } from 'node:crypto'
import { currentUsageContext, type UsageContext } from './usage-context'
import { CLAUDE_PER_MTOK, OPENAI_PER_MTOK, PRICE_VERSION, TRANSCRIPTION_PER_MIN, VOICE_PER_1K_CHARS, type TokenCounts } from './usage'

// Usage limits that hold even when many requests arrive at once. Before every paid call the server reserves its cost
// in Postgres (private.usage_reserve, one atomic statement per limit); afterwards it settles the real cost. Students
// can't reach these records: they live in schema private and only the lyceo_server role can call the functions.
//
// Without LYCEO_SERVER_DATABASE_URL reservations are skipped unless attributed accounting is explicitly enabled;
// opting in requires the ledger to be available before any paid call can start.

export type Reservation = { id: number; attempts?: true; attribution?: Readonly<UsageContext> } | null

/** Deploy migration 0012 before opting in. The original functions still support older app releases. */
export function usageAttemptsEnabled() {
  return process.env.LYCEO_USAGE_ATTEMPTS === '1'
}

export type Provider = 'anthropic' | 'elevenlabs' | 'openai'

/** A limit was reached. 429 for the student's own limits, 503 when the whole app is at its limit. */
export class UsageLimitError extends HttpError {
  constructor(public reason: 'daily' | 'busy' | 'app') {
    super(
      reason === 'app' ? 503 : 429,
      reason === 'daily'
        ? `You've reached today's study limit. It resets at midnight UTC (${resetsIn()}).`
        : reason === 'busy'
          ? 'Lyceo is still working on your last request. Try again in a moment.'
          : 'Lyceo is at capacity for today. Please try again later.',
    )
  }
}

function resetsIn(now = new Date()) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  const hours = Math.max(1, Math.round((next - now.getTime()) / 3_600_000))
  return hours === 1 ? 'in about an hour' : `in about ${hours} hours`
}

/** Characters per token used to estimate prompts before they're sent. Deliberately low, so estimates run high. */
const CHARS_PER_TOKEN = 3

/** A ceiling for one Claude call: the whole prompt plus every output token it's allowed. */
export function estimateClaudeUsd(model: string, promptChars: number, maxOutputTokens: number) {
  const price = CLAUDE_PER_MTOK[model] ?? CLAUDE_PER_MTOK['claude-sonnet-4-6']
  const inputTokens = Math.ceil(promptChars / CHARS_PER_TOKEN) + 500
  const longPrompt = model === 'claude-haiku-5-5' && inputTokens > 100_000
  const input = longPrompt ? 0.5 : price.input
  const output = longPrompt ? 2.5 : price.output
  return round6((inputTokens * input + maxOutputTokens * output) / 1e6)
}

/**
 * A ceiling for one model call on either provider. An OpenAI prompt may be written to its cache on OpenAI's own
 * initiative, billed above plain input, so the whole prompt is reserved at the cache-write price. `maxOutputTokens`
 * is the limit actually sent, reasoning included.
 */
export function estimateModelUsd(model: string, promptChars: number, maxOutputTokens: number) {
  const price = OPENAI_PER_MTOK[model]
  if (!price) return estimateClaudeUsd(model, promptChars, maxOutputTokens)
  const inputTokens = Math.ceil(promptChars / CHARS_PER_TOKEN) + 500
  const long = inputTokens > 272_000
  return round6(((long ? 2 : 1) * inputTokens * price.cacheWrite + (long ? 1.5 : 1) * maxOutputTokens * price.output) / 1e6)
}

export function estimateVoiceUsd(model: string, characters: number) {
  return round6((characters / 1000) * (VOICE_PER_1K_CHARS[model] ?? 0.08))
}

/** Audio length isn't known before transcription, so it's bounded by size: no real file has fewer than 4 KB a second. */
export function estimateTranscriptionUsd(model: string, bytes: number) {
  const seconds = Math.min(bytes / 4000, 4 * 3600)
  return round6((seconds / 60) * (TRANSCRIPTION_PER_MIN[model] ?? 0.006))
}

export async function reserveUsage(opts: {
  task: string
  provider: Provider
  model: string
  userId: string | null | undefined
  estimateUsd: number
  studySessionId?: number | null
}): Promise<Reservation> {
  const sql = trustedDb()
  if (!sql) {
    if (usageAttemptsEnabled()) throw new HttpError(503, 'Lyceo is having trouble right now. Please try again in a minute.')
    return null
  }
  try {
    const attempts = usageAttemptsEnabled()
    const attribution = Object.freeze({ ...currentUsageContext(), attemptId: currentUsageContext().attemptId ?? randomUUID() })
    const [row] = attempts
      ? await sql`
        select private.usage_reserve_attributed(
          ${opts.userId ?? null}::uuid, ${opts.task}, ${opts.provider}, ${opts.model},
          ${Math.min(opts.estimateUsd, 5)}::numeric, ${PRICE_VERSION}, ${opts.studySessionId ?? null}::bigint,
          ${attribution.materialId ?? null}::bigint, ${attribution.lessonId ?? null}::bigint,
          ${attribution.sectionId ?? null}::text, ${attribution.jobId ?? null}::uuid,
          ${attribution.jobAttemptId ?? null}::uuid, ${attribution.attemptId}::uuid
        ) as id`
      : await sql`
        select private.usage_reserve(
          ${opts.userId ?? null}::uuid, ${opts.task}, ${opts.provider}, ${opts.model},
          ${Math.min(opts.estimateUsd, 5)}::numeric, ${PRICE_VERSION}, ${opts.studySessionId ?? null}::bigint
        ) as id`
    return { id: Number(row.id), attribution, ...(attempts ? { attempts: true as const } : {}) }
  } catch (err) {
    const code = pgCode(err)
    if (code === 'LY001') throw new UsageLimitError('daily')
    if (code === 'LY003') throw new UsageLimitError('busy')
    if (code === 'LY002') throw new UsageLimitError('app')
    // Fail closed: without a reservation the call doesn't happen.
    console.error('Could not reserve usage', err)
    throw new HttpError(503, 'Lyceo is having trouble right now. Please try again in a minute.')
  }
}

/** Records the real cost. Never throws: an unsettled reservation keeps counting at its estimate, which is safe. */
export async function settleUsage(
  reservation: Reservation,
  outcome: {
    ok: boolean
    costUsd: number | null
    tokens?: TokenCounts
    characters?: number
    seconds?: number
    latencyMs?: number
    cached?: boolean
    providerRequestId?: string | null
    providerResponseId?: string | null
  },
) {
  const sql = trustedDb()
  if (!sql || !reservation) return
  // Older usage_settle treated a failed unknown cost as free. Until 0012 is enabled, leave its reservation intact
  // instead. It stops occupying an in-flight slot after the existing timeout and can be reconciled after migration.
  if (!reservation.attempts && outcome.costUsd === null) return
  const t = outcome.tokens
  try {
    if (reservation.attempts) {
      await sql`
        select private.usage_settle_attributed(
          ${reservation.id}::bigint, ${outcome.ok}, ${outcome.costUsd}::numeric,
          ${t?.inputTokens ?? null}::integer, ${t?.outputTokens ?? null}::integer,
          ${t?.cacheReadTokens ?? null}::integer, ${t?.cacheWriteTokens ?? null}::integer,
          ${outcome.characters ?? null}::integer, ${outcome.seconds ?? null}::numeric,
          ${outcome.latencyMs ?? null}::integer, ${outcome.cached ?? false},
          ${outcome.providerRequestId ?? null}::text, ${outcome.providerResponseId ?? null}::text
        )`
    } else await sql`
      select private.usage_settle(
        ${reservation.id}::bigint, ${outcome.ok}, ${outcome.costUsd}::numeric,
        ${t?.inputTokens ?? null}::integer, ${t?.outputTokens ?? null}::integer,
        ${t?.cacheReadTokens ?? null}::integer, ${t?.cacheWriteTokens ?? null}::integer,
        ${outcome.characters ?? null}::integer, ${outcome.seconds ?? null}::numeric,
        ${outcome.latencyMs ?? null}::integer, ${outcome.cached ?? false}
      )`
  } catch (err) {
    console.error('Could not settle usage', err)
  }
}

/** Trusted-server operation after a provider record resolves an unknown or corrects an earlier priced estimate.
 * A stable reconciliationKey makes retries idempotent. No browser/API route exposes this operation. */
export async function reconcileUsage(opts: {
  userId: string | null
  reservationId: number
  costUsd: number
  reconciliationKey: string
  ok: boolean
  tokens?: TokenCounts
  characters?: number
  seconds?: number
  providerRequestId?: string | null
  providerResponseId?: string | null
}): Promise<boolean> {
  if (!usageAttemptsEnabled()) throw new Error('Usage reconciliation requires migration 0012 and LYCEO_USAGE_ATTEMPTS=1')
  const sql = trustedDb()
  if (!sql) throw new Error('Usage reconciliation requires the trusted server database')
  if (!Number.isFinite(opts.costUsd) || opts.costUsd < 0 || opts.costUsd > 50)
    throw new Error('Reconciled cost is out of range')
  if (!opts.reconciliationKey.trim() || opts.reconciliationKey.length > 200)
    throw new Error('A stable reconciliation key is required')
  const t = opts.tokens
  const [row] = await sql`
    select private.usage_reconcile(
      ${opts.userId}::uuid, ${opts.reservationId}::bigint, ${opts.costUsd}::numeric,
      ${opts.reconciliationKey}::text, ${opts.ok},
      ${t?.inputTokens ?? null}::integer, ${t?.outputTokens ?? null}::integer,
      ${t?.cacheReadTokens ?? null}::integer, ${t?.cacheWriteTokens ?? null}::integer,
      ${opts.characters ?? null}::integer, ${opts.seconds ?? null}::numeric,
      ${opts.providerRequestId ?? null}::text, ${opts.providerResponseId ?? null}::text
    ) as changed`
  return row.changed === true
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6
