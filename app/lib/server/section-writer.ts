import 'server-only'
import { checkSection, repairSection, type CheckIssue, type SectionExpectation } from '../lesson-checks'
import type { StreamEvent } from '../stream-events'
import { setAsideFigures } from '../written-lesson'

// Writes one lesson section until it passes Lyceo's checks, or says honestly that it couldn't.
//
//   generating -> validating -> complete
//                    |-> retrying (a rewrite of that section only, from its draft and what failed) -> validating ...
//                    `-> failed (the best draft is kept, not shown; a retry starts from it)
//
// Nothing here talks to a database or a provider: `call` makes one model call and `save` keeps the outcome, so the
// whole flow runs in the tests with fakes. Rewrites stay within one request's time: a new attempt starts only if the
// longest one so far still fits before the deadline, and a call still running at the deadline is stopped, so the
// student always gets an answer before the platform would cut the request off.

/** stableSystem: the system message is the one every section shares (prompts-v2.ts: the stable layout), so it may be cached. */
export type ModelRequest = { system: string; prompt: string; maxOutputTokens: number; stableSystem?: boolean }

export type SectionOutcome = {
  status: 'complete' | 'failed'
  content: string
  /** Model calls made for this section so far, across requests. */
  attempts: number
  problems: CheckIssue[]
  warnings: CheckIssue[]
}

export type CallKind = 'config' | 'provider'

export const SECTION_FAILED = {
  checks: 'This section didn’t come out right, so Lyceo hasn’t shown it as finished. Try again: Lyceo will rewrite it.',
  time: 'Writing this section is taking longer than usual. Try again: Lyceo will pick up from where it got to.',
  provider: 'Lyceo couldn’t reach its writing model just now. Try again in a minute.',
  config: 'Lyceo can’t write lessons right now because of a setup problem on our side. It has been logged.',
  unknown: 'Something went wrong while Lyceo was writing this section. Try again.',
} as const

const TIME_UP = 'time-up'

/** Warnings about a figure that a rewrite, made for another reason, is told about. */
const FIGURE_REPAIRS = new Set(['figure-invalid', 'figure-limit'])

export async function writeCheckedSection(d: {
  expect: SectionExpectation
  first: ModelRequest
  rewrite: (draft: string, problems: CheckIssue[]) => ModelRequest
  /** One streamed model call. Resolves with the text and the model's finish reason; rejects if the call failed. */
  call: (req: ModelRequest, attempt: number, onText: (chunk: string) => void, signal: AbortSignal) => Promise<{ text: string; finishReason: string }>
  /** Whether a failed call was a configuration problem (no retry can help) or the provider's. */
  classify: (err: unknown) => CallKind
  /** A message of Lyceo's own to show for a failed call instead (a daily limit reached, say). */
  messageOf?: (err: unknown) => string | undefined
  emit: (e: StreamEvent) => void
  save: (outcome: SectionOutcome) => Promise<void>
  /** A failed draft kept by an earlier request: this request starts by rewriting it. */
  previous?: { draft: string; problems: CheckIssue[]; attempts: number } | null
  /** The student left: stop, and keep what there is. */
  signal?: AbortSignal
  maxAttempts?: number
  budgetMs?: number
  now?: () => number
}): Promise<SectionOutcome | null> {
  const now = d.now ?? Date.now
  const started = now()
  const budget = d.budgetMs ?? 270_000
  const maxAttempts = d.maxAttempts ?? 3
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(TIME_UP), budget)
  const left = () => stop.abort('left')
  if (d.signal?.aborted) left()
  d.signal?.addEventListener('abort', left, { once: true })

  let best = d.previous?.draft.trim() ? { content: d.previous.draft, problems: d.previous.problems, warnings: [] as CheckIssue[] } : null
  let improved = false
  let attempts = d.previous?.attempts ?? 0
  let longest = 0
  let shown = false
  let ending: keyof typeof SECTION_FAILED = 'checks'
  let message: string | undefined
  try {
    for (let i = 1; i <= maxAttempts; i++) {
      if (i > 1 && now() - started + longest * 1.1 > budget) {
        ending = 'time'
        break
      }
      // A figure that can't be drawn never causes a rewrite. When something else does, what is wrong with the figure
      // is on the list too, so the rewrite can put it right at no cost of its own.
      const req = best ? d.rewrite(best.content, [...best.problems, ...best.warnings.filter((w) => FIGURE_REPAIRS.has(w.code))]) : d.first
      d.emit({ type: 'state', state: best ? 'retrying' : 'generating', attempt: i })
      if (shown) d.emit({ type: 'reset' })
      shown = false
      const began = now()
      let out: { text: string; finishReason: string }
      try {
        attempts++
        out = await d.call(req, i, (text) => {
          shown = true
          d.emit({ type: 'delta', text })
        }, stop.signal)
      } catch (err) {
        if (stop.signal.aborted) ending = stop.signal.reason === TIME_UP ? 'time' : 'checks'
        else {
          ending = d.classify(err)
          message = d.messageOf?.(err)
        }
        break
      }
      longest = Math.max(longest, now() - began)
      d.emit({ type: 'state', state: 'validating', attempt: i })
      let content = repairSection(out.text, d.expect.title, d.expect)
      let result = checkSection(content, d.expect)
      // A malformed visual need not cost the student the explanation or a rewrite. If a whole draft fails only
      // because of what a malformed figure block did to the text around it, it can be kept with that block set
      // aside. A checked numerical contradiction is an academic error: hiding its figure would hide the check,
      // while leaving the wrong teaching in place. It must take the normal correction/failure path.
      if (!result.ok && out.finishReason === 'stop' && !result.errors.some((p) => p.code === 'figure-text-mismatch')) {
        const aside = repairSection(setAsideFigures(out.text), d.expect.title, d.expect)
        const again = aside === content ? null : checkSection(aside, d.expect)
        if (again?.ok) {
          console.warn(JSON.stringify({ event: 'section_figure_set_aside', section: d.expect.id, attempt: i, problems: result.errors.map((p) => p.code) }))
          content = aside
          result = again
        }
      }
      const problems =
        out.finishReason === 'stop'
          ? result.errors
          : [{ code: 'cut-off', message: `The section stopped before it was finished (${out.finishReason}): it must be complete, and no longer than it needs to be.` }, ...result.errors]
      if (!problems.length) {
        const outcome: SectionOutcome = { status: 'complete', content, attempts, problems: [], warnings: result.warnings }
        await d.save(outcome)
        d.emit({ type: 'complete', content })
        return outcome
      }
      console.warn(JSON.stringify({ event: 'section_check_failed', section: d.expect.id, attempt: i, problems: problems.map((p) => p.code) }))
      if (content.trim() && (!best || problems.length <= best.problems.length)) {
        best = { content, problems, warnings: result.warnings }
        improved = true
      }
    }
  } finally {
    clearTimeout(timer)
    d.signal?.removeEventListener('abort', left)
  }
  const outcome: SectionOutcome | null = best
    ? { status: 'failed', content: best.content, attempts, problems: best.problems, warnings: best.warnings }
    : null
  if (outcome && (improved || attempts !== (d.previous?.attempts ?? 0))) await d.save(outcome)
  if (!d.signal?.aborted)
    d.emit({ type: 'failed', message: message ?? SECTION_FAILED[ending], retryable: ending !== 'config' })
  return outcome
}
