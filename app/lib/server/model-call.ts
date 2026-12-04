import 'server-only'
import { APICallError, RetryError } from 'ai'
import { NDJSON, type StreamEvent } from '../stream-events'
import { HttpError } from './auth'
import { MODEL_INFO, ModelConfigError, requireKey } from './models'
import type { Route } from './model-routing'

// How a routed model call fails, and what happens then. The AI SDK already retries a provider's transient errors
// (twice, with backoff) before a call fails. After that:
//   - a configuration error (unknown model, missing key) is raised as it is: nothing replaces the model silently;
//   - the student closing the page stops the call;
//   - Lyceo's own refusal (a daily limit reached, the usage ledger unavailable) is passed on as it is, with its message;
//   - any other provider failure (an outage, a rate limit, no access to the model) moves the call to the route's
//     fallback, the model today's Lyceo uses, logged as {"event":"ai_fallback"} and recorded on the call's usage line.

export type Failure = 'config' | 'abort' | 'refused' | 'access' | 'provider'

// Preserve the original error type/message for existing UX, while remembering that a failed provider preceded it.
// In particular, a missing fallback key or its budget refusal does not prove the primary request did no work.
const afterUncertainProvider = new WeakSet<object>()

export function isAbort(err: unknown) {
  const name = (err as { name?: string } | null)?.name
  return name === 'AbortError' || name === 'TimeoutError'
}

/** What kind of failure an error is, and a one-line description for the logs (never a key or a prompt). */
export function failureOf(err: unknown): { kind: Failure; detail: string } {
  if (err instanceof ModelConfigError) return { kind: 'config', detail: err.message }
  if (isAbort(err)) return { kind: 'abort', detail: 'aborted' }
  if (err instanceof HttpError) return { kind: 'refused', detail: err.message }
  const cause = RetryError.isInstance(err) ? err.lastError : err
  if (APICallError.isInstance(cause)) {
    const status = cause.statusCode
    const detail = `HTTP ${status ?? '?'}: ${cause.message.slice(0, 200)}`
    return { kind: status === 401 || status === 403 || status === 404 ? 'access' : 'provider', detail }
  }
  return { kind: 'provider', detail: err instanceof Error ? `${err.name}: ${err.message.slice(0, 200)}` : String(err) }
}

/**
 * Whether a routed call failed in Lyceo's configuration/budget checks before any uncertain provider attempt.
 * Use this for durable retry decisions, not failureOf alone: the final error can come from the fallback's setup
 * after its primary already started. Ordinary provider failures and aborts are never assumed free or unstarted.
 */
export function failedBeforeProvider(err: unknown): boolean {
  const kind = failureOf(err).kind
  return (kind === 'config' || kind === 'refused')
    && !(err !== null && typeof err === 'object' && afterUncertainProvider.has(err))
}

/**
 * Runs a call on the route's model, and once on its fallback if the provider fails. `run` gets the model to use and,
 * on the fallback, the model it replaces (for the usage record).
 */
export async function withFallback<T>(
  route: Route,
  run: (model: string, fallbackFrom?: string) => Promise<T>,
  env: Record<string, string | undefined> = process.env,
): Promise<{ value: T; model: string; fallbackFrom?: string }> {
  requireKey(route.model, env)
  try {
    return { value: await run(route.model), model: route.model }
  } catch (err) {
    const failure = failureOf(err)
    if (failure.kind === 'config' || failure.kind === 'abort' || failure.kind === 'refused' || !route.fallback) throw err
    console.error(
      JSON.stringify({
        event: 'ai_fallback',
        task: route.task,
        from: route.model,
        to: route.fallback,
        reason: failure.kind,
        detail: failure.detail,
      }),
    )
    try {
      requireKey(route.fallback, env)
      return { value: await run(route.fallback, route.model), model: route.fallback, fallbackFrom: route.model }
    } catch (fallbackError) {
      if (fallbackError !== null && typeof fallbackError === 'object') afterUncertainProvider.add(fallbackError)
      throw fallbackError
    }
  }
}

/** The model's name for the logs and the record. */
export const modelName = (id: string) => MODEL_INFO[id]?.name ?? id

/**
 * A response that streams events (stream-events.ts) while `run` works. `run` ends the answer with a "complete" or a
 * "failed" event; if it throws or returns without one, the browser is told it failed, with `failMessage`. The
 * student closing the page aborts `signal`, unless finishOnDisconnect keeps the requested section running.
 */
export function eventResponse(
  run: (emit: (e: StreamEvent) => void, signal: AbortSignal) => Promise<void>,
  failMessage: string,
  options: {
    /** Finish only the section already requested; a closed browser no longer discards that paid work. */
    finishOnDisconnect?: boolean
    /** Registered by the route through Next's after(). Best effort within maxDuration, not a durable worker. */
    waitUntil?: (task: Promise<void>) => void
  } = {},
): Response {
  const abort = new AbortController()
  const encoder = new TextEncoder()
  let open = true
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let ended = false
      const emit = (e: StreamEvent) => {
        if (!open || ended) return
        if (e.type === 'complete' || e.type === 'failed') ended = true
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`))
        } catch {
          open = false
        }
      }
      // Defer starting work until the route has registered its lifetime with the platform.
      const task = Promise.resolve().then(async () => {
        try {
          if (!abort.signal.aborted) await run(emit, abort.signal)
        } catch (err) {
          if (!isAbort(err)) console.error('event stream failed', failureOf(err).detail)
        }
        if (!ended && !abort.signal.aborted) emit({ type: 'failed', message: failMessage, retryable: true })
        if (open) {
          open = false
          try {
            controller.close()
          } catch {
            // Already closed by the browser.
          }
        }
      })
      try {
        options.waitUntil?.(task)
      } catch (err) {
        abort.abort(err)
        throw err
      }
      return task
    },
    cancel() {
      open = false
      if (!options.finishOnDisconnect) abort.abort()
    },
  })
  return new Response(body, {
    headers: { 'Content-Type': NDJSON, 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  })
}
