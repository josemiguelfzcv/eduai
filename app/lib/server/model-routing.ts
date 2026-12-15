import 'server-only'
import { modelInfo, ModelConfigError, type Effort } from './models'

// Which model does which job. One place, pure and tested: UI components never choose a model.
//
//   LYCEO_AI_ROUTING=legacy  (the default) today's setup: every task on LYCEO_MODEL, or claude-sonnet-4-6.
//   LYCEO_AI_ROUTING=v2      GPT-6.2 Sol plans and writes lessons and corrective feedback; GPT-6 Luna maps materials
//                            into skills and answers Ask Lyceo, escalating to Sol when a question needs more.
//
// Exam Readiness also uses the blueprint model for its rounds. Other modules (Quick Check, study sessions and voice) stay on the legacy model in
// both, until it has been measured. Per-task overrides: LYCEO_MODEL_LESSON, LYCEO_MODEL_EXPLANATION, LYCEO_MODEL_ASK,
// LYCEO_MODEL_ASK_ESCALATION, LYCEO_MODEL_SKILL_MAP. Skill mapping can escalate a map that fails its checks to a
// stronger model, only when LYCEO_MODEL_SKILL_MAP_ESCALATION names one (gpt-6.1-terra, say); unset, it doesn't.
//
// After a provider failure (an outage, no access), LYCEO_AI_FALLBACK decides what happens:
//   unset   lessons, feedback and Ask Lyceo fall back to the legacy model (logged and recorded); skill mapping doesn't
//   none    nothing falls back: the failure is reported as it is
//   legacy  everything routed, skill mapping included, falls back to the legacy model
// Switching LYCEO_AI_ROUTING back to legacy restores today's behaviour exactly.

export type Task =
  | 'lesson-plan'
  | 'lesson-section'
  | 'explanation'
  | 'ask'
  | 'ask-escalated'
  | 'skill-map-escalated'
  | 'skill-map'
  | 'exam-practice'
  | 'questions'
  | 'practice'
  | 'guided'
  | 'grade'
  | 'voice-lesson'

export type Profile = 'legacy' | 'v2'

export type Route = {
  task: Task
  profile: Profile
  model: string
  effort?: Effort
  /** After a provider failure (not a failed check), the model to try instead; null when there is none. */
  fallback: string | null
}

type Env = Record<string, string | undefined>

export function profileOf(env: Env = process.env): Profile {
  const raw = (env.LYCEO_AI_ROUTING ?? 'legacy').trim().toLowerCase()
  if (raw === 'legacy' || raw === '') return 'legacy'
  if (raw === 'v2') return 'v2'
  throw new ModelConfigError(`LYCEO_AI_ROUTING must be "legacy" or "v2", not "${env.LYCEO_AI_ROUTING}".`)
}

export const legacyModel = (env: Env = process.env) => env.LYCEO_MODEL?.trim() || 'claude-sonnet-4-6'

// Exam rounds use the same configured model as their course-material blueprint.
const examSourceModel = { model: 'gpt-6-luna', override: 'LYCEO_MODEL_SKILL_MAP' }

const V2: Partial<Record<Task, { model: string; override: string }>> = {
  'lesson-plan': { model: 'gpt-6.2-sol', override: 'LYCEO_MODEL_LESSON' },
  'lesson-section': { model: 'gpt-6.2-sol', override: 'LYCEO_MODEL_LESSON' },
  explanation: { model: 'gpt-6.2-sol', override: 'LYCEO_MODEL_EXPLANATION' },
  ask: { model: 'gpt-6-luna', override: 'LYCEO_MODEL_ASK' },
  'ask-escalated': { model: 'gpt-6.2-sol', override: 'LYCEO_MODEL_ASK_ESCALATION' },
  'skill-map': examSourceModel,
  'exam-practice': examSourceModel,
}

/** Tasks that fall back to the legacy model only when LYCEO_AI_FALLBACK=legacy says so. */
const FALLBACK_ONLY_IF_ASKED: Task[] = ['skill-map', 'skill-map-escalated', 'exam-practice']

function fallbackSetting(env: Env): 'default' | 'none' | 'legacy' {
  const raw = (env.LYCEO_AI_FALLBACK ?? '').trim().toLowerCase()
  if (raw === '') return 'default'
  if (raw === 'none' || raw === 'legacy') return raw
  throw new ModelConfigError(`LYCEO_AI_FALLBACK must be unset, "none" or "legacy", not "${env.LYCEO_AI_FALLBACK}".`)
}

/** The model for a task under the configured profile. Throws on an unknown model id rather than guessing. */
export function route(task: Task, env: Env = process.env): Route {
  const profile = profileOf(env)
  // The legacy model is used exactly as today, whatever LYCEO_MODEL says (see providerOf).
  const legacy = legacyModel(env)
  const v2 = profile === 'v2' ? V2[task] : undefined
  if (!v2) return { task, profile, model: legacy, fallback: null }
  const model = env[v2.override]?.trim() || v2.model
  modelInfo(model)
  const setting = fallbackSetting(env)
  const allowed = setting === 'legacy' || (setting === 'default' && !FALLBACK_ONLY_IF_ASKED.includes(task))
  const fallback = !allowed || model === legacy ? null : legacy
  return { task, profile, model, fallback }
}

/**
 * Skill mapping's escalation model, if one is configured (LYCEO_MODEL_SKILL_MAP_ESCALATION, v2 only), else null. It
 * is used for a map that still fails its checks after a retry, never because a provider failed.
 */
export function skillMapEscalation(env: Env = process.env): Route | null {
  if (profileOf(env) !== 'v2') return null
  const model = env.LYCEO_MODEL_SKILL_MAP_ESCALATION?.trim()
  if (!model) return null
  modelInfo(model)
  const legacy = legacyModel(env)
  return {
    task: 'skill-map-escalated',
    profile: 'v2',
    model,
    fallback: fallbackSetting(env) === 'legacy' && model !== legacy ? legacy : null,
  }
}

// ---------- Ask Lyceo: when Luna hands a question to Sol ----------

export type EscalationReason =
  | 'derivation'
  | 'math'
  | 'still-confused'
  | 'repeated-question'
  | 'struggling-skill'
  | 'graded-work'
  | 'multi-part'
  | 'failed-check'

export type AskSignals = {
  question: string
  /** The passage the student selected, if any. */
  quote?: string | null
  /** The conversation so far, oldest first. */
  history: { role: 'student' | 'lyceo'; content: string }[]
  /** Skills of the section being read that the student's answers show they haven't got yet. */
  strugglingSkills: string[]
  /** The material is a graded assignment. */
  graded: boolean
}

const DERIVATION =
  /\b(derive|derivation|prove|proof|show (?:that|why|how)|step[- ]by[- ]step|walk (?:me )?through|work (?:it |this )?out|where does .* come from|how do (?:we|you|i) get|why (?:is|does) .* (?:equal|=)|from scratch)\b/i
// A request to carry out a computation, not a question that happens to use the word ("how does it compute this?").
const COMPUTE =
  /^\s*(?:please\s+)?(?:compute|calculate|solve|evaluate|simplify|differentiate|integrate|find)\b|\b(?:can|could|would) you (?:compute|calculate|solve|evaluate|simplify|work out|find)\b|\bwhat (?:is|are) the (?:value|values|result) of\b|\bhow (?:do|would|can) (?:i|we|you) (?:compute|calculate|solve)\b|\bwhat is .* (?:if|when) .*\d/i
const CONFUSED =
  /\b(still (?:don'?t|do not|confused|lost|not)|doesn'?t make sense|does not make sense|i don'?t (?:get|understand) (?:it|this|that|why)|that didn'?t help|explain (?:it )?again|another way|i'?m (?:still )?(?:lost|confused)|makes no sense|what do you mean)\b/i
const SOLVE_FOR_ME = /\b(answer (?:to|for) (?:problem|question|exercise)|solve (?:problem|question|exercise|this for me)|(?:problem|exercise|question) \d+\b|homework|the answers?\b)/i

const MATH_WEIGHT = /\\(?:sum|prod|int|frac|partial|nabla|mathbb|mathcal|begin|sqrt|log|exp|arg\s*min|arg\s*max|top|operatorname)/g

/** How much math a piece of text carries: formulas and the heavier LaTeX inside them. */
function mathLoad(text: string) {
  const formulas = text.match(/\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)/g) ?? []
  const heavy = formulas.join(' ').match(MATH_WEIGHT)?.length ?? 0
  return { formulas: formulas.length, heavy }
}

const STOP = new Set(
  'what why how does did the and are for with this that them they then when which would could should into your from about have there just also really mean means'.split(' '),
)
/** The same question again: most of its content words were in the last one (at least two of them). */
const sameQuestion = (a: string, b: string) => {
  const w = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 3 && !STOP.has(x)))
  const x = w(a)
  const y = w(b)
  const shared = [...x].filter((t) => y.has(t)).length
  return shared >= 2 && shared / Math.min(x.size, y.size) >= 0.75
}
/** Asking to have a claim confirmed ("..., right?"), which after a correction means the misconception persists. */
const CONFIRMING = /\b(?:right|correct|true|isn't it|is that so|am i right)\s*\?|^\s*so\b[^?]*\?/i
const CORRECTED = /^\s*no\b|\bnot\b|n't\b/i

/**
 * Whether an Ask Lyceo question should go to the stronger model, and why. Quick, contextual questions (a definition,
 * a clarification of a sentence, a simple follow-up) stay with the fast model; the rules below hand over the ones it
 * hasn't been shown to handle: derivations, heavy or computational math, a student still confused after an answer,
 * the same question asked again, a skill the student is struggling with, and anything touching graded work.
 */
export function escalation(signals: AskSignals): { escalate: boolean; reasons: EscalationReason[] } {
  const reasons: EscalationReason[] = []
  // Phones and Macs type curly apostrophes: "don’t" is "don't".
  const s = { ...signals, question: signals.question.replace(/[\u2018\u2019]/g, "'") }
  if (DERIVATION.test(s.question)) reasons.push('derivation')
  // Heavy math is the student's own: a computation to carry out, or a question dense with formulas. A selected
  // passage with a few formulas in it doesn't make a question about it heavy; only one dense with them does.
  const asked = mathLoad(s.question)
  const quoted = mathLoad(s.quote ?? '')
  if (COMPUTE.test(s.question) || asked.heavy >= 2 || asked.formulas >= 3 || quoted.heavy >= 4) reasons.push('math')
  const answered = s.history.some((m) => m.role === 'lyceo')
  const lastAnswer = [...s.history].reverse().find((m) => m.role === 'lyceo')
  if (answered && (CONFUSED.test(s.question) || (CONFIRMING.test(s.question) && CORRECTED.test(lastAnswer?.content ?? ''))))
    reasons.push('still-confused')
  const lastQuestion = [...s.history].reverse().find((m) => m.role === 'student')
  if (answered && lastQuestion && sameQuestion(lastQuestion.content, s.question)) reasons.push('repeated-question')
  // A skill the student's answers show they haven't got, and a "why" that follows an answer already given.
  if (s.strugglingSkills.length && answered && /\bwhy\b/i.test(s.question)) reasons.push('struggling-skill')
  if (s.graded && SOLVE_FOR_ME.test(s.question)) reasons.push('graded-work')
  if (s.question.length > 700 || (s.question.match(/\?/g)?.length ?? 0) >= 3) reasons.push('multi-part')
  return { escalate: reasons.length > 0, reasons }
}
