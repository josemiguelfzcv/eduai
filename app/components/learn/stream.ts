'use client'

import { followEvents, readEvents, type StreamState } from '../../lib/stream-events'
import { ApiError, apiFetch, supabase } from '../../lib/supabase'

/** Lyceo couldn't write a complete answer, and said why; `retryable` is false when trying again can't help yet. */
export class WritingFailed extends ApiError {
  constructor(
    message: string,
    public retryable: boolean,
  ) {
    super(message, retryable ? 502 : 503)
  }
}

/**
 * POSTs with the student's session and follows an answer written as events (lib/stream-events.ts): `onDraft` gets the
 * text as it stands (a rewrite replaces a draft that failed Lyceo's checks), `onState` what Lyceo is doing. A JSON
 * answer (written and kept already) is passed through whole. Resolves with the content that was kept; rejects with
 * WritingFailed, carrying the server's own message, when no complete answer could be written.
 */
export async function postEvents(
  url: string,
  body: unknown,
  on: { onDraft?: (text: string) => void; onState?: (state: StreamState, attempt: number) => void },
  signal?: AbortSignal,
): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const res = await apiFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  })
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok) {
    const problem = type.includes('json') ? await res.json().catch(() => null) : null
    throw new ApiError(problem?.error ?? 'Something went wrong. Try again.', res.status)
  }
  if (type.includes('application/json')) {
    const { content } = (await res.json()) as { content: string }
    on.onDraft?.(content)
    return content
  }
  const follow = followEvents()
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const take = (events: ReturnType<typeof readEvents>['events']) => {
    for (const e of events) {
      follow.apply(e)
      if (e.type === 'delta' || e.type === 'reset') on.onDraft?.(follow.draft)
      else if (e.type === 'state') on.onState?.(e.state, e.attempt)
    }
  }
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>
    try {
      chunk = await reader.read()
    } catch (err) {
      if (signal?.aborted) throw err
      throw new WritingFailed('The connection to Lyceo dropped before it finished. Try again.', true)
    }
    if (chunk.done) break
    const read = readEvents(buffer + decoder.decode(chunk.value, { stream: true }))
    buffer = read.rest
    take(read.events)
  }
  take(readEvents(`${buffer}${decoder.decode()}\n`).events)
  const end = follow.end
  if (!end) throw new WritingFailed('Lyceo stopped before finishing this. Try again.', true)
  if ('content' in end) return end.content
  throw new WritingFailed(end.message, end.retryable)
}

/** PUT with the student's session, kept alive while the page closes. */
export async function putKeepalive(url: string, body: unknown) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  await apiFetch(url, {
    method: 'PUT',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(body),
  }).catch(() => {})
}
