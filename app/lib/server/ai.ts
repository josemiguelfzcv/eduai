import 'server-only'
import { anthropic } from '@ai-sdk/anthropic'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import type { Lesson, Personalization, Segment } from '../lesson'
import { getStyle } from '../learning-styles'
import { estimateModelUsd, reserveUsage, settleUsage } from './budget'
import { providerOf } from './models'
import type { TechnicalDepth } from '../depth'
import { describeStudent, MAX_SOURCE_CHARS } from './prompts'
import { recordUsage, tokensFromSdk } from './usage'
import { providerIds, withUsageAttempt } from './usage-context'

export { describeStudent, MAX_SOURCE_CHARS }

const MODEL_ID = process.env.LYCEO_MODEL || 'claude-sonnet-4-6'
/** Grading can move to a different model once the benchmark shows it's as good (see bench/). */
const GRADE_MODEL_ID = process.env.LYCEO_GRADE_MODEL || MODEL_ID

/**
 * Runs one model call (Claude or OpenAI, by the model's id): reserves its worst-case cost against the daily limits
 * (where configured), makes the call, then logs and settles its real tokens, cost and latency, whether it succeeds or
 * fails. `budget.maxOutputTokens` is the limit actually sent to the model.
 */
export async function tracked<T extends { usage: Parameters<typeof tokensFromSdk>[0] }>(
  task: string,
  model: string,
  userId: string | null | undefined,
  budget: {
    promptChars: number
    maxOutputTokens: number
    studySessionId?: number | null
    fallbackFrom?: string
    /** For the usage record: the technical depth a lesson call was made at. */
    depth?: TechnicalDepth
    /** For the usage record: the model a call was escalated from (skill mapping). */
    escalatedFrom?: string
  },
  run: () => Promise<T>,
): Promise<T> {
  return withUsageAttempt(async () => {
    const provider = providerOf(model)
    const { fallbackFrom, depth, escalatedFrom } = budget
    const reservation = await reserveUsage({
      task,
      provider,
      model,
      userId,
      estimateUsd: estimateModelUsd(model, budget.promptChars, budget.maxOutputTokens),
      studySessionId: budget.studySessionId,
    })
    const started = Date.now()
    try {
      const result = await run()
      const tokens = tokensFromSdk(result.usage)
      const latencyMs = Date.now() - started
      const ids = providerIds(result)
      const record = recordUsage({ task, provider, model, latencyMs, ok: true, tokens, userId, fallbackFrom, depth, escalatedFrom, ...ids })
      await settleUsage(reservation, { ok: true, costUsd: record.costUsd, tokens, latencyMs, ...ids })
      return result
    } catch (err) {
      const latencyMs = Date.now() - started
      const tokens = usageFromError(err)
      const ids = providerIds(err)
      const record = recordUsage({ task, provider, model, latencyMs, ok: false, userId, fallbackFrom, depth, escalatedFrom, tokens, ...ids })
      await settleUsage(reservation, { ok: false, costUsd: record.costUsd, tokens, latencyMs, ...ids })
      throw err
    }
  })
}

/** Parsing/output errors can carry known consumption even though the requested result was unusable. */
function usageFromError(error: unknown) {
  if (!error || typeof error !== 'object' || !('usage' in error) || !error.usage || typeof error.usage !== 'object') return undefined
  return tokensFromSdk(error.usage as Parameters<typeof tokensFromSdk>[0])
}

const THEO = `You are Theo, the tutor inside Lyceo. You're in your early twenties, warm, encouraging and a little funny, and you explain things the way the best TA does in office hours. You teach from the student's own course material and don't wander off into tangents.`

const LESSON_RULES = `The lesson is delivered in segments. In each segment a text-to-speech voice reads the narration while short notes appear on a chalkboard, and then the student answers one check question.

Narration:
- Plain spoken English, 80 to 170 words per segment, speaking to the student as "you".
- No LaTeX, symbols, markdown or lists. Say math the way you'd say it out loud ("x squared", "the probability of A given B").
- Refer to the board when it helps ("look at the board").

Board:
- 2 to 5 short lines per segment, each under 60 characters.
- Math goes in LaTeX between single dollar signs, like $P(A \\mid B)$. Use $$...$$ for at most one key formula per segment.
- Never use a dollar sign for money; write USD instead.

Check question:
- One per segment, answerable in a sentence, a number or a short expression.
- It tests the segment's main idea, not trivia. Include a short ideal answer.

Always write in English, even when the material is in another language.`

const segmentSchema = z.object({
  concept: z.string().describe('Name of the concept, 2 to 6 words'),
  narration: z.string().describe('What Theo says out loud, plain spoken English, no LaTeX'),
  board: z.array(z.string()).describe('2 to 5 short chalkboard lines, math in $...$'),
  check: z.object({
    question: z.string(),
    idealAnswer: z.string(),
  }),
})

const lessonSchema = z.object({
  title: z.string().describe('Short, specific lesson title'),
  estimatedMinutes: z.number().describe('Whole minutes'),
  segments: z.array(segmentSchema),
})

function clean(lesson: z.infer<typeof lessonSchema>) {
  return {
    ...lesson,
    estimatedMinutes: Math.max(1, Math.round(lesson.estimatedMinutes) || lesson.segments.length * 2),
    segments: lesson.segments
      .filter((s) => s.narration.trim())
      .map((s) => ({
        ...s,
        board: s.board
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 6),
      })),
  }
}

export async function writeLesson(opts: {
  courseTitle: string
  material: string
  student: Personalization
  model?: string
  userId?: string | null
}): Promise<Omit<Lesson, 'meta'>> {
  const model = opts.model ?? MODEL_ID
  const system = `${THEO}\n\n${LESSON_RULES}`
  const prompt = `Write a lesson that teaches the most important ideas in this course material.

Course: ${opts.courseTitle || 'Not given'}

${describeStudent(opts.student)}

Material:
<material>
${opts.material.slice(0, MAX_SOURCE_CHARS)}
</material>`
  const maxOutputTokens = 8000
  const { output } = await tracked(
    'lesson',
    model,
    opts.userId,
    { promptChars: system.length + prompt.length, maxOutputTokens },
    () =>
      generateText({
        model: anthropic(model),
        system,
        output: Output.object({ schema: lessonSchema }),
        maxOutputTokens,
        prompt,
      }),
  )
  const lesson = clean(output)
  if (!lesson.segments.length) throw new Error('The model returned an empty lesson')
  return lesson
}

export async function writeReview(opts: {
  courseTitle: string
  missed: { segment: Segment; wrongAnswers: string[] }[]
  student: Personalization
  model?: string
  userId?: string | null
}): Promise<Omit<Lesson, 'meta'>> {
  const model = opts.model ?? MODEL_ID
  const style = getStyle(opts.student.styleId)
  const missed = opts.missed
    .map(
      ({ segment, wrongAnswers }, i) => `Concept ${i + 1}: ${segment.concept}
How it was explained before: ${segment.narration}
Board before: ${segment.board.join(' | ')}
Check question: ${segment.check.question}
What the student answered: ${wrongAnswers.map((a) => `"${a}"`).join(', ') || 'no answer recorded'}`,
    )
    .join('\n\n')

  const system = `${THEO}\n\n${LESSON_RULES}`
  const prompt = `Write a short review lesson (one segment per concept, at most 4) for the concepts below, which the student did not get on the first try in "${opts.courseTitle}".
Explain each one from a different angle than before${style ? ` (${style.fallback})` : ''}, address the misunderstanding their answers show, and write a new check question.

${describeStudent(opts.student)}

${missed}`
  const maxOutputTokens = 6000
  const { output } = await tracked(
    'review',
    model,
    opts.userId,
    { promptChars: system.length + prompt.length, maxOutputTokens },
    () =>
      generateText({
        model: anthropic(model),
        system,
        output: Output.object({ schema: lessonSchema }),
        maxOutputTokens,
        prompt,
      }),
  )
  const lesson = clean(output)
  if (!lesson.segments.length) throw new Error('The model returned an empty review')
  return lesson
}

const gradeSchema = z.object({
  correct: z.boolean(),
  feedback: z.string().describe('1 or 2 sentences reacting to what the student actually wrote'),
  reexplanation: z
    .string()
    .describe('If incorrect: 60 to 120 words of spoken English from a new angle, no LaTeX. If correct: empty string'),
  reexplanationBoard: z
    .array(z.string())
    .describe('If incorrect: 1 to 3 board lines, math in $...$. If correct: empty'),
})

export type Grade = z.infer<typeof gradeSchema>

export async function gradeAnswer(opts: {
  segment: Segment
  answer: string
  styleId: string | null
  missedBefore: number
  model?: string
  userId?: string | null
}): Promise<Grade> {
  const { segment, answer } = opts
  const model = opts.model ?? GRADE_MODEL_ID
  const style = getStyle(opts.styleId)
  const angle = style
    ? style.fallback
    : 'Use a different approach than the original explanation, such as a concrete example with numbers or an analogy.'

  const system = `${THEO}

You are grading one check-in answer in a one-on-one lesson.
- Be fair: accept answers that show the right idea even if they're loosely worded or have small slips. Numbers within rounding count.
- Feedback reacts to what the student actually wrote, warmly and specifically. Light humor is welcome; never be mean. If the answer is a guess, "idk" or nonsense, call it out kindly.
- If the answer is wrong, re-explain the idea from a different angle than before and connect it to what they wrote. ${angle}
- Spoken text has no LaTeX or symbols. Board lines put math in $...$.
- If the answer is correct, leave the re-explanation empty.`
  const prompt = `Concept: ${segment.concept}
How it was explained: ${segment.narration}
Board: ${segment.board.join(' | ')}
Question: ${segment.check.question}
Ideal answer: ${segment.check.idealAnswer || 'Not provided; judge from the explanation.'}
${opts.missedBefore > 0 ? `The student has already missed this question ${opts.missedBefore} time(s), so try a noticeably different explanation.\n` : ''}
Student's answer: <answer>${answer}</answer>`
  const maxOutputTokens = 1500
  const { output } = await tracked(
    'grade',
    model,
    opts.userId,
    { promptChars: system.length + prompt.length, maxOutputTokens },
    () =>
      generateText({
        model: anthropic(model),
        system,
        output: Output.object({ schema: gradeSchema }),
        maxOutputTokens,
        prompt,
      }),
  )
  return {
    ...output,
    reexplanation: output.correct ? '' : output.reexplanation.trim(),
    reexplanationBoard: output.correct ? [] : output.reexplanationBoard.filter(Boolean).slice(0, 4),
  }
}

/** The model stopped before finishing its answer (it hit the output limit, a filter, or stopped for another reason). */
/**
 * One streamed model call (a lesson section, an Ask Lyceo answer), with the same guard as tracked(): reserved
 * against the daily limits before it starts, settled with its real tokens and cost after, whatever happens. Each chunk
 * goes to `onText` as it arrives, and the call resolves with the whole text and the model's own finish reason ("stop"
 * when the answer is complete, "length" when the output limit cut it off), so the caller can check it before anything
 * is kept: a cut-off or failing answer is never saved as if it were whole. It rejects only when the call itself failed
 * (the provider's error, or `signal` aborting it), after settling it.
 */
export async function trackedStreamCall(opts: {
  task: string
  model: string
  userId: string
  promptChars: number
  maxOutputTokens: number
  fallbackFrom?: string
  depth?: TechnicalDepth
  signal?: AbortSignal
  onText?: (chunk: string) => void
  start: (
    signal: AbortSignal,
    onError: (error: unknown) => void,
  ) => {
    textStream: AsyncIterable<string>
    usage: PromiseLike<Parameters<typeof tokensFromSdk>[0]>
    finishReason: PromiseLike<string>
    response?: PromiseLike<unknown>
  }
}): Promise<{ text: string; finishReason: string; costUsd: number | null }> {
  return withUsageAttempt(async () => {
    const provider = providerOf(opts.model)
    const reservation = await reserveUsage({
      task: opts.task,
      provider,
      model: opts.model,
      userId: opts.userId,
      estimateUsd: estimateModelUsd(opts.model, opts.promptChars, opts.maxOutputTokens),
    })
    const started = Date.now()
    const abort = new AbortController()
    const stop = () => abort.abort(opts.signal?.reason)
    if (opts.signal?.aborted) stop()
    opts.signal?.addEventListener('abort', stop, { once: true })
    let failure: unknown = null
    let settled = false
    let observedTokens: ReturnType<typeof tokensFromSdk>
    let ids: ReturnType<typeof providerIds> = {}
    const base = { task: opts.task, provider, model: opts.model, userId: opts.userId, fallbackFrom: opts.fallbackFrom, depth: opts.depth }
    try {
      const result = opts.start(abort.signal, (error) => (failure ??= error))
      // Observe settled metadata even if iteration fails. Never block an aborted stream waiting for missing usage.
      const usageDone = Promise.resolve(result.usage).then((usage) => { observedTokens = tokensFromSdk(usage) }, () => {})
      const responseDone = Promise.resolve(result.response).then((response) => { ids = providerIds(response) }, () => {})
      const finishDone = Promise.resolve(result.finishReason)
      // Iteration may throw before this promise is awaited. Still observe its rejection immediately.
      void finishDone.catch(() => {})
      let text = ''
      for await (const chunk of result.textStream) {
        text += chunk
        opts.onText?.(chunk)
      }
      if (abort.signal.aborted) throw abort.signal.reason ?? new DOMException('Aborted', 'AbortError')
      if (failure) throw failure
      const [, , finishReason] = await Promise.all([usageDone, responseDone, finishDone])
      const tokens = observedTokens
      const latencyMs = Date.now() - started
      const complete = finishReason === 'stop'
      const record = recordUsage({ ...base, latencyMs, ok: complete, tokens, finishReason, ...ids })
      settled = true
      await settleUsage(reservation, { ok: complete, costUsd: record.costUsd, tokens, latencyMs, ...ids })
      return { text, finishReason, costUsd: record.costUsd }
    } catch (err) {
      if (!settled) {
        // Let already-resolved SDK metadata reach its handlers, but don't wait for a provider that stopped replying.
        await Promise.resolve()
        const latencyMs = Date.now() - started
        const tokens = observedTokens ?? usageFromError(err)
        ids = { ...ids, ...providerIds(err) }
        const record = recordUsage({ ...base, latencyMs, ok: false, tokens, ...ids })
        await settleUsage(reservation, { ok: false, costUsd: record.costUsd, tokens, latencyMs, ...ids })
      }
      throw err
    } finally {
      opts.signal?.removeEventListener('abort', stop)
    }
  })
}
