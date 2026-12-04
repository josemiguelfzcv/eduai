import 'server-only'
import { createHash } from 'node:crypto'
import { HttpError } from './auth'
import { pgCode, trustedDb } from './trusted-db'

// Durable ownership of one paid generation, not an exactly-once provider guarantee. Snapshots, checkpoints and
// results are private. Project only appropriate result fields to a browser. Off: claim returns disabled. On:
// unavailable storage fails closed. Settling an existing lease still works after the flag has been turned off.

export type GenerationTask = 'lesson-plan' | 'lesson-section' | 'material-map' | 'unit-check'
export type GenerationStatus = 'claimed' | 'running' | 'retryable' | 'unknown' | 'completed'
export type GenerationJob<Snapshot = unknown, Result = unknown, Checkpoint = unknown> = {
  id: string
  userId: string
  materialId: number
  lessonId: number | null
  task: GenerationTask
  sourceVersion: string
  planVersion: string
  unitId: string
  status: GenerationStatus
  /** The first request's inputs, unchanged across every retry of this identity. */
  snapshot: Snapshot
  checkpoint: Checkpoint | null
  result: Result | null
  fence: number
  leaseExpiresAt: string | null
  providerInFlight: boolean
  retryRequiresReview: boolean
  errorCode: string | null
  createdAt: string
  updatedAt: string
}
export type GenerationLease = {
  jobId: string
  userId: string
  /** New on every acquisition; also the jobAttemptId for usage attribution. */
  token: string
  fence: number
}
export type GenerationJobInput<Snapshot = unknown> = {
  userId: string
  materialId: number
  lessonId?: number | null
  task: GenerationTask
  /** Include material/extractor revision. generationVersion makes stable JSON fingerprints. */
  sourceVersion: string
  /** Include plan/depth/prompt/routing version where those change the generation's meaning. */
  planVersion?: string
  unitId?: string
  snapshot: Snapshot
  leaseMs?: number
}
export type GenerationClaim<Snapshot = unknown, Result = unknown, Checkpoint = unknown> =
  | { kind: 'disabled' }
  | { kind: 'acquired'; job: GenerationJob<Snapshot, Result, Checkpoint>; lease: GenerationLease }
  | { kind: 'pending'; job: GenerationJob<Snapshot, Result, Checkpoint> }
  | { kind: 'completed'; job: GenerationJob<Snapshot, Result, Checkpoint> }
  | { kind: 'unknown'; job: GenerationJob<Snapshot, Result, Checkpoint> }

const DEFAULT_LEASE_MS = 360_000
const TASKS = new Set<GenerationTask>(['lesson-plan', 'lesson-section', 'material-map', 'unit-check'])
const UNAVAILABLE = 'Lyceo couldn’t prepare this lesson right now. Please try again in a moment.'

export function generationJobsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ['on', '1', 'true'].includes((env.LYCEO_GENERATION_JOBS ?? '').trim().toLowerCase())
}

/** A stale lease never authorizes another provider request or a write of its result. */
export class GenerationLeaseLostError extends HttpError {
  constructor() {
    super(409, 'This lesson request is no longer active. Open the lesson again to check its progress.')
  }
}
function db() {
  const sql = trustedDb()
  if (!sql) throw new HttpError(503, UNAVAILABLE)
  return sql
}
async function call<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (err instanceof HttpError) throw err
    if (pgCode(err) === '42501') throw new HttpError(404, 'That lesson is not available.')
    console.error(JSON.stringify({ event: 'generation_job_unavailable', code: pgCode(err) ?? 'unknown' }))
    throw new HttpError(503, UNAVAILABLE)
  }
}
function jsonText(value: unknown, sorted = false): string {
  const text = JSON.stringify(value, (_key, v) => {
    if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint' || (typeof v === 'number' && !Number.isFinite(v)))
      throw new TypeError('Generation data must be serializable JSON.')
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const proto = Object.getPrototypeOf(v)
      if (proto !== Object.prototype && proto !== null) throw new TypeError('Generation data must use plain JSON objects.')
      if (sorted) return Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]]))
    }
    return v
  })
  if (text === undefined) throw new TypeError('Generation data must be serializable JSON.')
  return text
}
function payload(value: unknown, maxBytes: number): Record<string, unknown> {
  const text = jsonText(value)
  const out: unknown = JSON.parse(text)
  if (!out || typeof out !== 'object' || Array.isArray(out) || Buffer.byteLength(text, 'utf8') > maxBytes)
    throw new TypeError('Generation data must be a bounded JSON object.')
  return out as Record<string, unknown>
}
/** Stable for object key ordering, sensitive to values and array ordering. Contains no source text. */
export function generationVersion(value: unknown): string {
  return createHash('sha256').update(jsonText(value, true)).digest('hex')
}
type JobRow = {
  id: string; user_id: string; material_id: number | string; lesson_id: number | string | null
  task: GenerationTask; source_version: string; plan_version: string; unit_id: string; status: GenerationStatus
  snapshot: unknown; checkpoint: unknown | null; result: unknown | null; fence: number
  lease_expires_at: string | null; provider_in_flight: boolean; retry_requires_review: boolean; error_code: string | null
  created_at: string; updated_at: string
}
function jobOf<S, R, C>(row: JobRow): GenerationJob<S, R, C> {
  return {
    id: row.id, userId: row.user_id, materialId: Number(row.material_id),
    lessonId: row.lesson_id === null ? null : Number(row.lesson_id),
    task: row.task, sourceVersion: row.source_version, planVersion: row.plan_version, unitId: row.unit_id,
    status: row.status, snapshot: row.snapshot as S, checkpoint: row.checkpoint as C | null, result: row.result as R | null,
    fence: row.fence, leaseExpiresAt: row.lease_expires_at, providerInFlight: row.provider_in_flight,
    retryRequiresReview: row.retry_requires_review,
    errorCode: row.error_code, createdAt: row.created_at, updatedAt: row.updated_at,
  }
}
function identity(o: GenerationJobInput) {
  const bounded = (v: string, min: number, max: number) => typeof v === 'string' && v.length >= min && v.length <= max
  const leaseMs = o.leaseMs ?? DEFAULT_LEASE_MS
  if (!o.userId || !Number.isSafeInteger(o.materialId) || o.materialId < 1
    || (o.lessonId != null && (!Number.isSafeInteger(o.lessonId) || o.lessonId < 1))
    || !TASKS.has(o.task) || !bounded(o.sourceVersion, 1, 128)
    || !bounded(o.planVersion ?? '', 0, 128) || !bounded(o.unitId ?? '', 0, 120)
    || !Number.isFinite(leaseMs) || leaseMs < 30_000 || leaseMs > 900_000)
    throw new TypeError('Invalid generation identity or lease duration.')
  if ((o.task === 'lesson-section' || o.task === 'unit-check') && (!o.lessonId || !o.unitId))
    throw new TypeError('A generation unit must belong to a saved lesson.')
  return Math.ceil(leaseMs / 1000)
}

/**
 * Claim before any paid request. pending/unknown/completed NEVER authorizes a call.
 * The winner uses job.snapshot and any safe checkpoint returned, not its newer local inputs.
 */
export async function claimGenerationJob<S = unknown, R = unknown, C = unknown>(
  o: GenerationJobInput<S>,
): Promise<GenerationClaim<S, R, C>> {
  if (!generationJobsEnabled()) return { kind: 'disabled' }
  const seconds = identity(o)
  const snapshot = payload(o.snapshot, 2_000_000)
  return call(async () => {
    const sql = db()
    const [row] = await sql`
      select private.generation_job_claim(
        ${o.userId}::uuid, ${o.materialId}::bigint, ${o.lessonId ?? null}::bigint, ${o.task},
        ${o.sourceVersion}, ${o.planVersion ?? ''}, ${o.unitId ?? ''}, ${sql.json(snapshot as never)}, ${seconds}::integer
      ) as value`
    const value = row.value as { kind: 'acquired' | 'pending' | 'completed' | 'unknown'; job: JobRow; token?: string }
    const job = jobOf<S, R, C>(value.job)
    if (value.kind === 'acquired') {
      if (!value.token) throw new Error('Generation claim did not return a lease.')
      return { kind: 'acquired', job, lease: { jobId: job.id, userId: job.userId, token: value.token, fence: job.fence } }
    }
    return { kind: value.kind, job }
  })
}
export async function readGenerationJob<S = unknown, R = unknown, C = unknown>(
  userId: string, jobId: string,
): Promise<GenerationJob<S, R, C>> {
  return call(async () => {
    const [row] = await db()`select private.generation_job_read(${userId}::uuid, ${jobId}::uuid) as value`
    return jobOf<S, R, C>(row.value)
  })
}
/** Immediately before the paid phase; a second begin without a known-outcome checkpoint is refused. */
export async function startGenerationProvider(lease: GenerationLease): Promise<void> {
  return call(async () => {
    const [row] = await db()`select private.generation_job_start(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer
    ) as ok`
    if (row.ok !== true) throw new GenerationLeaseLostError()
  })
}
export async function heartbeatGenerationJob(lease: GenerationLease): Promise<void> {
  return call(async () => {
    const [row] = await db()`select private.generation_job_heartbeat(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer
    ) as ok`
    if (row.ok !== true) throw new GenerationLeaseLostError()
  })
}
/**
 * A partial checkpoint keeps provider risk. outcomeKnown=true means the WHOLE paid phase returned and permits
 * recovery from this checkpoint after a later crash, without repeating that phase. Never set it for mere deltas.
 * retrySafe=false guards a non-atomic write; expiry then requires review even after the provider finished. Clear
 * it with retrySafe=true only after that write completed. Omission preserves the previous guard.
 */
export async function checkpointGenerationJob(
  lease: GenerationLease, value: unknown, opts: { outcomeKnown?: boolean; retrySafe?: boolean } = {},
): Promise<void> {
  const checkpoint = payload(value, 1_000_000)
  return call(async () => {
    const sql = db()
    const [row] = await sql`select private.generation_job_checkpoint(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer,
      ${sql.json(checkpoint as never)}, ${opts.outcomeKnown === true}, ${opts.retrySafe ?? null}
    ) as ok`
    if (row.ok !== true) throw new GenerationLeaseLostError()
  })
}
export async function completeGenerationJob(lease: GenerationLease, value: unknown): Promise<void> {
  const result = payload(value, 1_000_000)
  return call(async () => {
    const sql = db()
    const [row] = await sql`select private.generation_job_complete(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer,
      ${sql.json(result as never)}
    ) as ok`
    if (row.ok !== true) throw new GenerationLeaseLostError()
  })
}
export type GenerationFailure = {
  safeToRetry: boolean
  /** Required for retry after provider start; absence conservatively leaves the outcome unknown. */
  outcomeKnown?: boolean
  result?: unknown
  checkpoint?: unknown
  /** Short classification only; never prompt/source text or a raw provider error. */
  errorCode?: string
}
export async function failGenerationJob<S = unknown, R = unknown, C = unknown>(
  lease: GenerationLease, failure: GenerationFailure,
): Promise<GenerationJob<S, R, C>> {
  const result = failure.result == null ? null : payload(failure.result, 1_000_000)
  const checkpoint = failure.checkpoint == null ? null : payload(failure.checkpoint, 1_000_000)
  const errorCode = failure.errorCode ?? null
  if (errorCode !== null && errorCode.length > 80) throw new TypeError('Generation error code is too long.')
  return call(async () => {
    const sql = db()
    const [row] = await sql`select private.generation_job_fail(
      ${lease.userId}::uuid, ${lease.jobId}::uuid, ${lease.token}::uuid, ${lease.fence}::integer,
      ${failure.safeToRetry}, ${failure.outcomeKnown === true},
      ${result === null ? null : sql.json(result as never)},
      ${checkpoint === null ? null : sql.json(checkpoint as never)}, ${errorCode}
    ) as value`
    if (!row.value) throw new GenerationLeaseLostError()
    return jobOf<S, R, C>(row.value)
  })
}
/**
 * Deliberate server resolution, never called automatically by claim/poll/timeout.
 * retry-confirmed explicitly accepts possible repeated paid work; completed needs a reconciled, validated result.
 */
export async function resolveUnknownGenerationJob<S = unknown, R = unknown, C = unknown>(
  o: { userId: string; jobId: string; expectedFence: number; reason: string } & (
    | { action: 'retry-confirmed'; result?: never }
    | { action: 'completed'; result: R }
  ),
): Promise<GenerationJob<S, R, C>> {
  if (!Number.isSafeInteger(o.expectedFence) || o.expectedFence < 1 || o.reason.trim().length < 8 || o.reason.length > 500)
    throw new TypeError('An explicit generation resolution needs the current fence and a reason.')
  const result = o.action === 'completed' ? payload(o.result, 1_000_000) : null
  return call(async () => {
    const sql = db()
    const [row] = await sql`select private.generation_job_resolve(
      ${o.userId}::uuid, ${o.jobId}::uuid, ${o.expectedFence}::integer, ${o.action},
      ${result === null ? null : sql.json(result as never)}, ${o.reason}
    ) as value`
    if (!row.value) throw new GenerationLeaseLostError()
    return jobOf<S, R, C>(row.value)
  })
}
/**
 * Non-overlapping pulses. onLost should abort the worker, including on DB failure. Always stop in finally.
 * After stop(), even a still-settling pulse cannot trigger onLost. The return value is synchronous stop():void.
 */
export function startGenerationHeartbeat(
  lease: GenerationLease,
  opts: {
    onLost: (error: unknown) => void
    signal?: AbortSignal
    intervalMs?: number
    /** Injectable pulse for deterministic offline worker tests. */
    pulse?: (lease: GenerationLease) => Promise<void>
  },
): () => void {
  const intervalMs = opts.intervalMs ?? 20_000
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) throw new TypeError('Heartbeat interval must be positive.')
  if (opts.signal?.aborted) return () => {}
  let stopped = false
  let pulsing = false
  const pulse = opts.pulse ?? heartbeatGenerationJob
  const stop = () => {
    if (stopped) return
    stopped = true
    clearInterval(timer)
    opts.signal?.removeEventListener('abort', stop)
  }
  const timer = setInterval(() => {
    if (stopped || pulsing) return
    pulsing = true
    void Promise.resolve().then(() => pulse(lease)).catch((err) => {
      if (stopped) return
      stop()
      opts.onLost(err)
    }).finally(() => { pulsing = false })
  }, intervalMs)
  timer.unref?.()
  opts.signal?.addEventListener('abort', stop, { once: true })
  return stop
}
