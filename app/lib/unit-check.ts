import { MAX_ROUNDS, roundsUsed } from './study'
import type { AnswerView, SessionView } from './views'

// The Quick Check of one unit, answered inside the lesson (the learning loop): what it shows and what each thing the
// student does changes, decided here without a server or a browser.
//
// One question at a time. An answer gets its verdict at once, with the worked solution the question was written
// with: nothing more is asked of a model for it. A longer explanation and a new problem are written only when the
// student asks for them (the "explaining" event, which nothing but their own click sends). Leaving the check at any
// point records nothing for the questions not answered.
//
// The session is closed as soon as nothing more can be asked of it: at the last answer, unless that answer is a miss
// the student may still ask to have explained (only an open session can write that), and then when they go on or
// leave the page. A check with every question answered is never left open behind the student.
//
// The session itself is an ordinary Quick Check: the server's view of it (lib/views.ts) says which question is next
// and what was answered. This file adds only what the page has to remember between two requests.

export type CheckStep = SessionView['steps'][number]

/** The answer just given, as the server graded it. It stays on screen until the student moves on. */
export type CheckResult = { itemId: string; verdict: string; feedback: string | null; uncertain: boolean; dontKnow: boolean }

export type CheckState = {
  /** idle: not started on this page. starting: being written, or fetched. open: in front of the student. closed: over. */
  phase: 'idle' | 'starting' | 'open' | 'closed'
  view: SessionView | null
  busy: 'answer' | 'explain' | 'finish' | null
  /** What the student has typed for each question, so nothing typed carries over to the next one. */
  drafts: Record<string, string>
  result: CheckResult | null
  /** The last answer could not be read as one answer: what the server asks, and for which question. */
  clarify: { itemId: string; message: string } | null
  error: string | null
  explainError: string | null
}

export const CHECK_IDLE: CheckState = { phase: 'idle', view: null, busy: null, drafts: {}, result: null, clarify: null, error: null, explainError: null }

export type CheckEvent =
  | { type: 'start' }
  | { type: 'opened'; view: SessionView }
  | { type: 'failed'; message: string }
  | { type: 'draft'; itemId: string; text: string }
  | { type: 'answering' }
  | { type: 'answered'; itemId: string; dontKnow: boolean; verdict: string; feedback: string | null; uncertain: boolean; clarify: string | null; view: SessionView }
  | { type: 'answer-failed'; message: string; view?: SessionView }
  | { type: 'next' }
  | { type: 'explaining' }
  | { type: 'explained'; view: SessionView }
  | { type: 'explain-failed'; message: string }
  | { type: 'finishing' }
  | { type: 'closed'; view?: SessionView }
  | { type: 'finish-failed'; message: string }

/** The answer that ended a question: anything but an unclear first answer, which the student may still clarify. */
export function finalAnswer(step: CheckStep | undefined): AnswerView | null {
  return step?.answers.find((a) => a.final) ?? null
}

/** Whether the student may ask for an explanation of the question they just missed: at most two per skill and session. */
export function canExplain(view: SessionView, itemId: string): boolean {
  const step = view.steps.find((s) => s.item.id === itemId && s.item.type === 'question')
  const final = finalAnswer(step)
  if (!step || !final || view.session.status !== 'active') return false
  if (final.verdict !== 'incorrect' && final.verdict !== 'partial') return false
  if (view.steps.some((s) => s.item.follows === itemId)) return false
  return roundsUsed(view.steps.map((s) => s.item), step.item.skill_id) < MAX_ROUNDS
}

export function checkReducer(s: CheckState, e: CheckEvent): CheckState {
  switch (e.type) {
    case 'start':
      // A second click while the first is on its way starts nothing.
      return s.phase === 'idle' ? { ...s, phase: 'starting', error: null } : s
    case 'opened':
      return { ...s, phase: e.view.session.status === 'active' ? 'open' : 'closed', view: e.view, busy: null, result: null, clarify: null, error: null, explainError: null }
    case 'failed':
      return { ...s, phase: 'idle', busy: null, error: e.message }
    case 'draft':
      return { ...s, drafts: { ...s.drafts, [e.itemId]: e.text } }
    case 'answering':
      return s.phase === 'open' && !s.busy ? { ...s, busy: 'answer', error: null } : s
    case 'answered':
      // An answer the server could not read as one answer is not a result: the question stays, with what it asks.
      return e.clarify
        ? { ...s, busy: null, view: e.view, clarify: { itemId: e.itemId, message: e.clarify }, result: null }
        : { ...s, busy: null, view: e.view, clarify: null, explainError: null, result: { itemId: e.itemId, verdict: e.verdict, feedback: e.feedback, uncertain: e.uncertain, dontKnow: e.dontKnow } }
    case 'answer-failed':
      return { ...s, busy: null, error: e.message, view: e.view ?? s.view }
    case 'next':
      return s.busy ? s : { ...s, result: null, error: null, explainError: null }
    case 'explaining':
      // Only for the answer on screen, only when one may be asked for, and never by itself: the page sends this
      // when the student presses the button, and from nowhere else.
      return s.phase === 'open' && !s.busy && s.view && s.result && canExplain(s.view, s.result.itemId) ? { ...s, busy: 'explain', explainError: null } : s
    case 'explained':
      // The explanation and its new problem are now the next thing in the session: the result gives way to them.
      return { ...s, busy: null, view: e.view, result: null, explainError: null }
    case 'explain-failed':
      return { ...s, busy: null, explainError: e.message }
    case 'finishing':
      return s.phase === 'open' && !s.busy ? { ...s, busy: 'finish' } : s
    case 'closed':
      return { ...s, phase: 'closed', busy: null, view: e.view ?? s.view, error: null }
    case 'finish-failed':
      return { ...s, busy: null, error: e.message }
  }
}

/** How a unit's check went, over its own questions (the new problems that follow an explanation are practice). */
export type CheckTally = { questions: number; answered: number; right: number }

export function checkTally(view: SessionView | null): CheckTally {
  const own = (view?.steps ?? []).filter((s) => s.item.type === 'question' && !s.item.follows)
  const finals = own.map(finalAnswer)
  return { questions: own.length, answered: finals.filter(Boolean).length, right: finals.filter((a) => a?.verdict === 'correct').length }
}

/** The tally in a sentence. */
export function tallyLine(t: CheckTally): string {
  if (!t.questions) return 'Quick Check done.'
  if (t.answered < t.questions) return `Quick Check: ${t.answered} of ${t.questions} answered.`
  return `Quick Check done: ${t.right} of ${t.questions} right.`
}

/** What a question is called: its place among the check's own questions, or a new problem after an explanation. */
export function questionLabel(view: SessionView, step: CheckStep): string {
  if (step.item.follows) return 'New problem'
  const own = view.steps.filter((s) => s.item.type === 'question' && !s.item.follows)
  return `Question ${own.indexOf(step) + 1} of ${own.length}`
}

/** What the check shows at one moment: one thing at a time. Null while there is nothing to show yet. */
export type CheckScreen =
  | {
      kind: 'question'
      step: CheckStep
      label: string
      /** The explanation the student asked for, when this question is the new problem that follows it. */
      explanation: CheckStep | null
      clarify: string | null
    }
  | {
      kind: 'feedback'
      step: CheckStep
      label: string
      result: CheckResult
      answer: AnswerView | null
      canExplain: boolean
      /** Nothing is left to answer after this one. */
      last: boolean
      tally: CheckTally
    }
  | { kind: 'done'; tally: CheckTally }
  | null

export function checkScreen(s: CheckState): CheckScreen {
  const view = s.view
  if (!view || s.phase === 'idle' || s.phase === 'starting') return null
  const tally = checkTally(view)
  if (s.result) {
    const step = view.steps.find((x) => x.item.id === s.result!.itemId)
    if (step)
      return {
        kind: 'feedback',
        step,
        label: questionLabel(view, step),
        result: s.result,
        answer: finalAnswer(step),
        // Offered only while the session can still write one: not once it is closed, or being closed.
        canExplain: s.phase === 'open' && s.busy !== 'finish' && canExplain(view, step.item.id),
        last: !view.current,
        tally,
      }
  }
  if (s.phase === 'closed' || !view.current) return { kind: 'done', tally }
  const index = view.steps.findIndex((x) => x.item.id === view.current)
  const step = view.steps[index]
  if (!step) return { kind: 'done', tally }
  const before = view.steps[index - 1]
  return {
    kind: 'question',
    step,
    label: questionLabel(view, step),
    explanation: before?.item.type === 'explanation' && !!step.item.follows && before.item.follows === step.item.follows ? before : null,
    clarify: s.clarify?.itemId === step.item.id ? s.clarify.message : null,
  }
}

/** Whether every question still open was left unanswered: the student is skipping the rest, not finishing. */
export function questionsLeft(s: CheckState): boolean {
  return s.phase === 'open' && !!s.view?.current
}

/**
 * What the session needs once an answer has left nothing to answer. `close`: nothing more can be asked of it, so it
 * is closed there and then. `keep`: the answer is a miss the student may still ask to have explained, which only an
 * open session can write, so it stays open until they go on or leave. Null while a question remains (an answer the
 * server could not read as one leaves its question open).
 */
export function onceAnswered(view: SessionView, itemId: string): 'close' | 'keep' | null {
  if (view.session.status !== 'active' || view.current) return null
  return canExplain(view, itemId) ? 'keep' : 'close'
}

/** Every question is answered and the session is still open: leaving the page closes it, nothing being left to come back to. */
export function closesOnLeaving(s: CheckState): boolean {
  return s.phase === 'open' && s.busy !== 'finish' && !!s.view && s.view.session.status === 'active' && !s.view.current
}
