import 'server-only'
import { setTimeout as delay } from 'node:timers/promises'
import { HttpError } from './auth'
import {
  claimGenerationJob,
  checkpointGenerationJob,
  completeGenerationJob,
  failGenerationJob,
  heartbeatGenerationJob,
  readGenerationJob,
  startGenerationHeartbeat,
  startGenerationProvider,
  type GenerationJobInput,
  type GenerationLease,
} from './generation-jobs'
import { withUsageContext } from './usage-context'

export { generationVersion } from './generation-jobs'

export class GenerationWorkError extends HttpError {
  constructor(message: string, public readonly retryable: boolean, status = 503, public readonly retrySafe = retryable) {
    super(status, message)
  }
}

const UNCERTAIN = 'This generation was interrupted and needs recovery before it can continue. Your saved work is safe.'
const PENDING = 'Lyceo is still preparing this. Open it again in a moment to pick up the same work.'

export type GenerationWork<S> = {
  /** The first owner's input, including its exact prompt, reused after a safe recovery. */
  snapshot: S
  saved: unknown
  signal: AbortSignal
  /** Server-only persistence can check this fence in the same transaction as its public write. */
  lease: GenerationLease | null
  beforePaid: () => Promise<void>
  /** A full provider response is known, or the provider was not called (configuration / budget refusal). */
  outcomeKnown: () => void
  /** Save a known result before writing it to the student's ordinary rows. It can be persisted again without AI. */
  checkpoint: (value: unknown, options?: { retrySafe?: boolean }) => Promise<void>
  assertCurrent: () => Promise<void>
}

/**
 * One paid operation, shared across processes through Postgres. Only the owner calls `run`; followers await its
 * result. Safe recovery keeps the first snapshot. A provider call with an uncertain result never restarts here.
 * The default (jobs off) preserves the old flow, with usage attribution, so migration and rollout are separate.
 */
export async function runGenerationWork<S, R>(
  input: GenerationJobInput<S>,
  run: (work: GenerationWork<S>) => Promise<R>,
  options: { signal?: AbortSignal; waitMs?: number; failureMessage?: string } = {},
): Promise<R> {
  const scope = { materialId: input.materialId, lessonId: input.lessonId ?? null, sectionId: input.unitId ?? null }
  let claim = await claimGenerationJob(input)
  if (claim.kind === 'disabled') {
    return withUsageContext(scope, () => run({
      snapshot: input.snapshot,
      saved: null,
      signal: options.signal ?? new AbortController().signal,
      lease: null,
      beforePaid: async () => {},
      outcomeKnown: () => {},
      checkpoint: async () => {},
      assertCurrent: async () => {},
    }))
  }

  const until = Date.now() + (options.waitMs ?? 105_000)
  while (claim.kind === 'pending') {
    if (options.signal?.aborted) throw options.signal.reason ?? new DOMException('Aborted', 'AbortError')
    if (Date.now() >= until) throw new GenerationWorkError(PENDING, true, 409)
    await delay(Math.min(750, Math.max(1, until - Date.now())), undefined, { signal: options.signal })
    const job = await readGenerationJob(input.userId, claim.job.id)
    if (job.status === 'completed') return job.result as R
    if (job.status === 'unknown') throw new GenerationWorkError(UNCERTAIN, false, 409)
    // A peer's failed attempt is shown as a failure, not turned into another paid attempt by every waiter.
    if (job.status === 'retryable')
      throw new GenerationWorkError(options.failureMessage ?? 'Lyceo could not finish this. Please try again.', true)
    if (job.leaseExpiresAt !== null && Date.parse(job.leaseExpiresAt) <= Date.now()) claim = await claimGenerationJob(input)
  }
  if (claim.kind === 'disabled') throw new GenerationWorkError(PENDING, true)
  if (claim.kind === 'completed') return claim.job.result as R
  if (claim.kind === 'unknown') throw new GenerationWorkError(UNCERTAIN, false, 409)

  const { lease, job } = claim
  const controller = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal
  const stop = startGenerationHeartbeat(lease, { onLost: (err) => controller.abort(err), signal })
  let known = !job.providerInFlight
  let saved = job.checkpoint
  const work: GenerationWork<S> = {
    snapshot: job.snapshot as S,
    get saved() { return saved },
    signal,
    lease,
    async beforePaid() {
      signal.throwIfAborted()
      await startGenerationProvider(lease)
      known = false
    },
    outcomeKnown() { known = true },
    async checkpoint(value, options) {
      signal.throwIfAborted()
      // The caller must call outcomeKnown only after a returned response or a definite pre-provider refusal.
      await checkpointGenerationJob(lease, value, { outcomeKnown: known, ...options })
      saved = value
    },
    async assertCurrent() {
      signal.throwIfAborted()
      await heartbeatGenerationJob(lease)
    },
  }
  try {
    return await withUsageContext({ ...scope, jobId: job.id, jobAttemptId: lease.token }, async () => {
      const value = await run(work)
      signal.throwIfAborted()
      await completeGenerationJob(lease, value)
      return value
    })
  } catch (err) {
    try {
      await failGenerationJob(lease, {
        safeToRetry: known && !(err instanceof GenerationWorkError && !err.retrySafe),
        outcomeKnown: known,
        errorCode: err instanceof GenerationWorkError ? 'generation-failed' : 'interrupted',
      })
    } catch {
      // Losing the lease must not let this process change the current owner's state. Its expiry is conservative.
    }
    if (!known) throw new GenerationWorkError(UNCERTAIN, false, 409)
    throw err
  } finally {
    stop()
  }
}
