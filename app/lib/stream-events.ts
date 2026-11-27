// What the server tells the browser while it writes a lesson section or an Ask Lyceo answer: one JSON object per
// line. The text streams as it is written ("delta"); "reset" throws away a draft that failed Lyceo's checks before a
// rewrite streams in its place; the answer is final only with "complete", whose content is what was kept. "failed"
// says plainly that nothing complete could be written, and whether trying again can help.

export type StreamState = 'generating' | 'validating' | 'retrying'

export type StreamEvent =
  | { type: 'state'; state: StreamState; attempt: number }
  | { type: 'delta'; text: string }
  | { type: 'reset' }
  | { type: 'complete'; content: string }
  | { type: 'failed'; message: string; retryable: boolean }

export const NDJSON = 'application/x-ndjson; charset=utf-8'

const TYPES = new Set(['state', 'delta', 'reset', 'complete', 'failed'])

/** The whole events in `buffer`, and what is left of an event still arriving. Unreadable lines are skipped. */
export function readEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const lines = buffer.split('\n')
  const rest = lines.pop() ?? ''
  const events: StreamEvent[] = []
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const e = JSON.parse(line) as StreamEvent
      if (e && typeof e === 'object' && TYPES.has(e.type)) events.push(e)
    } catch {
      // A line that isn't an event is ignored, never shown.
    }
  }
  return { events, rest }
}

/** Follows the events of one answer: the draft as it stands, and how it ended. */
export function followEvents() {
  let draft = ''
  let state: StreamState | null = null
  let attempt = 0
  let end: { content: string } | { message: string; retryable: boolean } | null = null
  return {
    apply(e: StreamEvent) {
      if (end) return
      if (e.type === 'delta') draft += e.text
      else if (e.type === 'reset') draft = ''
      else if (e.type === 'state') {
        state = e.state
        attempt = e.attempt
      } else if (e.type === 'complete') end = { content: e.content }
      else end = { message: e.message, retryable: e.retryable }
    },
    get draft() {
      return draft
    },
    get state() {
      return state
    },
    get attempt() {
      return attempt
    },
    get end() {
      return end
    },
  }
}
