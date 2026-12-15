import type { MockPaper, MockResult } from './exam-mock'
// Readiness measures evidence against the entire confirmed blueprint.
export type ExamSkill = { topic: string; name: string; context: string; source: string; quote: string }
export type ExamBlueprint = {
  skills: ExamSkill[]
  profile: string
  basis: 'assessment' | 'practice' | 'lecture'
  sources: string[]
  omittedSkills?: number
  readingNotes?: { title: string; pages: number[] }[]
  instructions?: string
  duration?: number | null
  examType?: string
  sequence?: 'adaptive' | 'lecture'
  originals?: string[]
  roles?: string[]
  availableHours?: number | null
}
export type Round = {
  phase: 'topic' | 'reinforcement' | 'cumulative'
  skills: number[]
  start: number
  started?: number
}
export type Difficulty = 'foundation' | 'exam'
export type Evidence = {
  skill: number
  phase: Round['phase']
  level: Difficulty
  prompt: string
  mockId?: string
  criteria?: { point: string; met: boolean }[]
  credit?: number
  marked?: boolean
  roundStart?: number
  retry?: true
  assisted: boolean
  answer?: string
  verdict: 'correct' | 'partial' | 'incorrect' | 'unclear'
  feedback: string
  correction?: string
  at: string
}
export type PracticeQuestion = {
  id: string
  skill: number
  level: Difficulty
  prompt: string
  hint: string | null
  retry?: true
  marked?: boolean
  help?: string
}
export type PracticeState = {
  mock?: MockPaper
  results?: MockResult[]
  scope: string
  blueprint: ExamBlueprint
  approved: boolean
  history: Evidence[]
  round: Round
  current: PracticeQuestion | null
}
export type PracticeView = { version: number; state: PracticeState | null }

export const phaseNames = { topic: 'Topic round', reinforcement: 'Reinforcement', cumulative: 'Cumulative round' }
const norm = (text: string) => text.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
export const samePrompt = (a: string, b: string) => norm(a) === norm(b)
const independent = (e: Evidence) => e.verdict === 'correct' && !e.assisted && e.level === 'exam'

export function skillProof(history: Evidence[], skill: number) {
  const distinct = new Set<string>()
  let mixed = false
  for (const e of history) {
    if (e.skill !== skill || e.retry || e.verdict === 'unclear') continue
    if (e.level === 'exam' && !independent(e)) {
      distinct.clear()
      mixed = false
    } else if (independent(e)) {
      distinct.add(norm(e.prompt))
      if (e.phase === 'cumulative') mixed = true
    }
  }
  return { count: distinct.size, mastered: distinct.size >= 2 && mixed }
}

export function examMetrics(state: PracticeState) {
  return evidenceMetrics(state.history, state.blueprint.skills.length)
}
export function evidenceMetrics(history: Evidence[], total: number) {
  const attempts = history.filter((e) => e.verdict !== 'unclear')
  const alone = attempts.filter((e) => !e.assisted)
  let mastered = 0
  for (let i = 0; i < total; i++) if (skillProof(attempts, i).mastered) mastered++
  return {
    mastered,
    total,
    readiness: total ? Math.floor((100 * mastered) / total) : 0,
    covered: new Set(attempts.map((e) => e.skill)).size,
    independentCorrect: alone.filter((e) => e.verdict === 'correct').length,
    independentAttempts: alone.length,
    assisted: attempts.length - alone.length,
    attempts: attempts.length,
    examLevel: attempts.filter((e) => e.level === 'exam').length,
  }
}

function topicSkills(skills: ExamSkill[], topic: string) {
  return skills.flatMap((s, i) => (norm(s.topic) === norm(topic) ? [i] : []))
}
export function initialPractice(scope: string, blueprint: ExamBlueprint): PracticeState {
  return {
    scope,
    blueprint,
    approved: false,
    history: [],
    current: null,
    round: { phase: 'topic', skills: topicSkills(blueprint.skills, blueprint.skills[0].topic), start: 0 },
  }
}

export function retryableAnswer(state: PracticeState) {
  if (!state.approved || state.current || state.history.length <= state.round.start) return null
  const last = roundAttempts(state).at(-1)
  return last && last.verdict !== 'correct' ? last : null
}

// A failed first attempt earns one easier follow-up within the round. Remaining gaps
// return in reinforcement and cumulative rounds, so a student can always move forward.
export function nextQuestion(state: PracticeState): { skill: number; level: Difficulty } | null {
  const recent = roundAttempts(state).filter((e) => !e.retry)
  const last = recent.at(-1)
  if (
    last &&
    last.level === 'exam' &&
    !independent(last) &&
    state.round.phase !== 'cumulative' &&
    recent.filter((e) => e.skill === last.skill).length === 1
  ) {
    return { skill: last.skill, level: 'foundation' }
  }
  const remaining = state.round.skills.filter((i) => !recent.some((e) => e.skill === i))
  if (!remaining.length) return null
  if (state.round.phase === 'topic' && state.blueprint.sequence === 'lecture')
    return { skill: remaining[0], level: 'exam' }
  // Revisit the weakest skills first. Alternate topics during a mixed round when possible.
  const ranked = remaining
    .map((skill) => ({
      skill,
      proof: skillProof(state.history, skill).count,
      sameTopic:
        last && norm(state.blueprint.skills[last.skill].topic) === norm(state.blueprint.skills[skill].topic) ? 1 : 0,
    }))
    .sort((a, b) => (state.round.phase === 'cumulative' ? a.sameTopic - b.sameTopic : 0) || a.proof - b.proof)
  return { skill: ranked[0].skill, level: 'exam' }
}

export function followingRound(state: PracticeState): Round | null {
  if (nextQuestion(state) || state.current) return null
  const { skills } = state.blueprint
  const all = skills.map((_, i) => i)
  const start = state.history.length
  // A targeted detour must not cause any unvisited topics to be skipped.
  const visited = new Set(state.history.filter((e) => e.phase === 'topic').map((e) => e.skill))
  const next = all.find((i) => !visited.has(i))
  if (next !== undefined) return { phase: 'topic', skills: topicSkills(skills, skills[next].topic), start }
  if (state.round.phase === 'topic') {
    const gaps = all.filter((i) => !skillProof(state.history, i).count)
    if (gaps.length) return { phase: 'reinforcement', skills: gaps, start }
  }
  const unproven = all.filter((i) => !skillProof(state.history, i).mastered)
  return unproven.length
    ? { phase: 'cumulative', skills: state.round.phase === 'cumulative' ? unproven : all, start }
    : null
}

// Preserve the start, middle and end of long documents within the shared model context.
export function sampleText(text: string, chars: number) {
  if (text.length <= chars) return text
  const width = Math.floor((chars - 30) / 5)
  return Array.from({ length: 5 }, (_, i) => {
    const offset = Math.round((i * (text.length - width)) / 4)
    return text.slice(offset, offset + width)
  }).join('\n[…]\n')
}

export function examTree(state: PracticeState) {
  return state.blueprint.skills.map((skill, i) => ({
    topic: skill.topic,
    name: skill.name,
    source: skill.source,
    status: skillProof(state.history, i).mastered
      ? 'Demonstrated'
      : state.history.some((e) => e.skill === i)
        ? 'In practice'
        : 'Unassessed',
  }))
}
export type ExamTreeSkill = ReturnType<typeof examTree>[number]

export function roundAttempts(state: PracticeState) {
  return state.history.slice(state.round.start).filter((e) => !e.mockId)
}

// The overview and the practice screen must agree, including while showing
// feedback. Retries reuse a question number. A foundation follow-up adds one.
export function roundProgress(state: PracticeState) {
  const { current: q, round } = state
  const recent = roundAttempts(state),
    last = recent.at(-1)
  const seen = recent.filter((e) => !e.retry)
  const target = nextQuestion(state)
  const left = round.skills.filter((i) => !seen.some((e) => e.skill === i)).length
  const pending = q && !q.retry ? q : target
  const total = seen.length + left + (pending?.level === 'foundation' ? 1 : 0)
  const number = seen.length + (q && !q.retry ? 1 : 0)
  return { last, seen, target, number, total }
}

export const ratio = (n: number, d: number) => (d ? Math.floor((n * 100) / d) : 0)

export function topicProgress(state: PracticeState) {
  const { skills } = state.blueprint
  const seen = new Set(state.history.filter((e) => e.verdict !== 'unclear').map((e) => e.skill))
  const done = new Set(state.history.filter((e) => e.phase === 'topic').map((e) => e.skill))
  const topics = new Map<string, string>()
  for (const skill of skills) if (!topics.has(norm(skill.topic))) topics.set(norm(skill.topic), skill.topic)
  return [...topics.values()].map((name) => {
    const ids = topicSkills(skills, name)
    const proofs = ids.map((i) => skillProof(state.history, i))
    const mastered = proofs.filter((p) => p.mastered).length
    return {
      name,
      ids,
      mastered,
      percent: ratio(mastered, ids.length),
      attempted: ids.some((i) => seen.has(i)),
      complete: ids.every((i) => done.has(i)),
      gaps: ids.filter((_, i) => !proofs[i].count),
    }
  })
}
export function previewRound(state: PracticeState) {
  return state.current || nextQuestion(state) ? state.round : followingRound(state)
}
// A finished round has history too. Only resume a question or its feedback
// if the next activity is still part of the same round.
export function practiceNavigation(state: PracticeState) {
  const next = previewRound(state)
  const continuing = next === state.round && !!(state.current || roundAttempts(state).length)
  const first = !continuing && !state.history.some((e) => !e.mockId)
  let label = 'Return to overview'
  if (continuing) label = 'Resume practice'
  else if (next) label = first ? 'Start first round' : 'Start next round'
  return { next, continuing, first, label }
}

export function roundTitle(state: PracticeState, round: Round) {
  const names = new Set(round.skills.map((i) => state.blueprint.skills[i].topic))
  return names.size === 1 ? state.blueprint.skills[round.skills[0]].topic : phaseNames[round.phase]
}
export function practiceTarget(
  state: PracticeState,
  ids: number[],
  mode: 'topic' | 'reinforcement' | 'cumulative',
): Round | null {
  const skills = [...new Set(ids)]
  if (!skills.length || state.current || skills.some((i) => !Number.isInteger(i) || !state.blueprint.skills[i]))
    return null
  if (mode === 'topic') {
    const all = topicSkills(state.blueprint.skills, state.blueprint.skills[skills[0]].topic)
    if (skills.length !== all.length || !all.every((i) => skills.includes(i))) return null
  }
  return { skills, phase: mode, start: state.history.length }
}
