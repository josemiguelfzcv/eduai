import 'server-only'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'

/** Identifiers only. Never put prompts, answers, documents or other student content in this context. */
export type UsageContext = {
  materialId?: number | null
  lessonId?: number | null
  sectionId?: string | null
  jobId?: string | null
  /** The generation job's lease token; distinct from an individual model invocation. */
  jobAttemptId?: string | null
  /** One observed invocation. An SDK may make unobserved HTTP retries within this invocation. */
  attemptId?: string | null
  providerRequestId?: string | null
  providerResponseId?: string | null
}

const context = new AsyncLocalStorage<Readonly<UsageContext>>()
const empty: Readonly<UsageContext> = Object.freeze({})

export function currentUsageContext(): Readonly<UsageContext> {
  return context.getStore() ?? empty
}

/** Nested scopes inherit attribution, while concurrent requests remain isolated. Explicit null clears a field. */
export function withUsageContext<T>(next: UsageContext, run: () => T): T {
  const defined = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined))
  return context.run(Object.freeze({ ...currentUsageContext(), ...defined }), run)
}

/** Give every tracked invocation its own ID, even when it is a rewrite or fallback within the same job. */
export function withUsageAttempt<T>(run: () => T): T {
  return withUsageContext({ attemptId: randomUUID(), providerRequestId: null, providerResponseId: null }, run)
}

/** Read transport IDs from SDK metadata/errors without logging request bodies or error messages. */
export function providerIds(value: unknown): Pick<UsageContext, 'providerRequestId' | 'providerResponseId'> {
  if (!value || typeof value !== 'object') return {}
  const v = value as Record<string, unknown>
  const response = v.response && typeof v.response === 'object' ? v.response as Record<string, unknown> : v
  const headers = response.headers ?? v.responseHeaders
  const header = (name: string) => {
    if (headers instanceof Headers) return headers.get(name)
    if (!headers || typeof headers !== 'object') return null
    return Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]
  }
  const safe = (id: unknown) => typeof id === 'string' && /^[\w.:-]{1,256}$/.test(id) ? id : undefined
  const providerRequestId = safe(header('x-request-id') ?? header('request-id') ?? v.request_id ?? v.requestID)
  const providerResponseId = safe(response.id)
  return {
    ...(providerRequestId ? { providerRequestId } : {}),
    ...(providerResponseId ? { providerResponseId } : {}),
  }
}
