// Student Memory: what one student's own answers in one course add up to. Pure, and computed again from the stored
// evidence every time it is needed: no model writes it, nothing of it is kept apart from the answers themselves, so it
// can never fall behind them and changing these rules changes no data.
//
// It answers three different questions about each skill and keeps them apart:
//
//   no evidence     nothing was answered: nothing is known, and nothing is assumed.
//   weak evidence   too little to conclude: one missed answer, a partly right one, a grade that was uncertain.
//   established     enough to act on: the mastery policy confirmed the skill, or two of its last three answers were
//                   missed, or the same mistake came back.
//
// One wrong answer is never a diagnosis: the mistake it was graded with is not kept here at all, so nothing built on
// this memory can teach to it. Mastery itself is decided by mastery.ts; assessment eligibility comes from that same
// provisional policy, so an unverified model verdict cannot establish a difficulty or a successful performance here.

import type { TechnicalDepth } from '../depth'
import { gradeEligibleForEvidence, helpOf, isIndependentEvidence, receivedAssistance, skillState, type Evidence, type Facet, type SkillStateName } from '../mastery'

export const STUDENT_MEMORY_VERSION = 'student-memory-v1' as const

/** How much there is to go on. */
export type EvidenceLevel = 'none' | 'weak' | 'established'

/** A mistake the grader named, and how often it came back. */
export type ErrorPattern = {
  /** The grader's words for it (2 to 6 words), cleaned. */
  tag: string
  count: number
  /** On how many different days. */
  days: number
  /** How many of those times followed an explanation of this very skill. */
  afterHelp: number
  lastDay: string
}

export type FacetCount = { right: number; wrong: number }

export type SkillMemory = {
  skillId: number
  name: string
  /** The mastery policy's own state, as everywhere else in Lyceo. */
  state: SkillStateName
  /** Whether their answers show they can do it: established only when the policy confirmed it. */
  known: EvidenceLevel
  /** Whether their answers show a difficulty with it. */
  difficulty: EvidenceLevel
  /** Recorded answers, their days and the last day; assessment eligibility is checked separately for conclusions. */
  answers: number
  days: number
  lastDay: string | null
  missed: number
  /** Of the last three answers that count. */
  missedOfLast3: number
  /** The mistakes behind an established difficulty, most frequent first. Empty for any other skill. */
  errors: ErrorPattern[]
  /** Right on their own and wrong, by what the question asked for. */
  facets: Record<Facet, FacetCount>
  /** One kind of question answered well and another missed, each at least twice. */
  gap: { strong: Facet; weak: Facet } | null
  /** dependent: right at least twice, and never without a hint or an explanation first. */
  help: 'none' | 'some' | 'dependent'
  /** An established difficulty that an explanation of this skill did not clear: missed again after it. */
  persists: boolean
}

export type StudentProfile = { major: string | null; styleId: string | null; depth: TechnicalDepth | null }

export type StudentMemory = {
  version: typeof STUDENT_MEMORY_VERSION
  /** The student's local date the memory was computed for. */
  today: string
  /** What the student chose themselves. Never inferred. */
  profile: StudentProfile
  /** Every skill given, in the order given. */
  skills: SkillMemory[]
  answers: number
  days: number
  /** Across the course: one kind of question answered well and another missed (conceptual against procedural, say). */
  gap: { strong: Facet; weak: Facet; counts: Record<Facet, FacetCount> } | null
  /** Across the course: dependent when most right answers (at least three) came with a hint or after an explanation. */
  help: 'none' | 'some' | 'dependent'
  /**
   * How much support the evidence asks for, in place of a fixed pace. more: two established difficulties, one that
   * an explanation did not clear, or right answers that depend on help. less: most of what was checked is confirmed
   * and nothing is in difficulty. standard: anything else, including no evidence at all.
   */
  support: 'more' | 'standard' | 'less'
}

const FACETS: Facet[] = ['conceptual', 'procedural', 'application']

const STOP = new Set('the a an and or of to in on for with by from as at it is are be this that its their not no'.split(' '))

/** A grader's tag as it is kept: plain words on one line, at most 80 characters. Anything else in it is dropped. */
export function cleanTag(raw: string | null | undefined): string {
  return (raw ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[`"<>{}\[\]\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;:,\s]+$/, '')
    .slice(0, 80)
    .trim()
}

const stem = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)

/** The words a tag is recognized by: lower case, without the small words, singular where a plain -s plural ends. */
function tagWords(tag: string): string[] {
  return [
    ...new Set(
      tag
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 2 && !STOP.has(w))
        .map(stem),
    ),
  ]
}

/**
 * Whether two tags name the same mistake. Graders word a mistake a little differently each time ("wrong subtree",
 * "descends into the wrong subtree"): the same words in any order, or one tag's words all found in the other when it
 * has at least two, are the same mistake. Different mistakes that share a single word are not.
 */
export function sameMistake(a: string, b: string): boolean {
  const x = tagWords(a)
  const y = tagWords(b)
  if (!x.length || !y.length) return false
  const [small, large] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)]
  const shared = small.filter((w) => large.has(w)).length
  if (shared === small.length && small.length === large.size) return true
  return small.length >= 2 && shared === small.length
}

const emptyFacets = (): Record<Facet, FacetCount> => ({
  conceptual: { right: 0, wrong: 0 },
  procedural: { right: 0, wrong: 0 },
  application: { right: 0, wrong: 0 },
})

/** One kind of question answered well (at least two, three in four right) against one missed (at least two, a third right at most). */
function gapOf(counts: Record<Facet, FacetCount>): { strong: Facet; weak: Facet } | null {
  const rate = (c: FacetCount) => c.right / (c.right + c.wrong)
  const strong = FACETS.filter((f) => counts[f].right >= 2 && rate(counts[f]) >= 0.75).sort((a, b) => counts[b].right - counts[a].right)[0]
  const weak = FACETS.filter((f) => counts[f].wrong >= 2 && rate(counts[f]) <= 0.34).sort((a, b) => counts[b].wrong - counts[a].wrong)[0]
  return strong && weak && strong !== weak ? { strong, weak } : null
}

/** The mistakes named on missed and partly right answers, the same ones counted together. */
function errorPatterns(missed: Evidence[]): ErrorPattern[] {
  const groups: { tags: string[]; events: Evidence[] }[] = []
  for (const e of missed) {
    const tag = cleanTag(e.errorTag)
    if (!tagWords(tag).length) continue
    const group = groups.find((g) => g.tags.some((t) => sameMistake(t, tag)))
    if (group) {
      group.tags.push(tag)
      group.events.push(e)
    } else groups.push({ tags: [tag], events: [e] })
  }
  return groups
    .map((g) => {
      // The wording used most often names the group; among equals, the latest.
      const uses = new Map<string, number>()
      g.tags.forEach((t) => uses.set(t.toLowerCase(), (uses.get(t.toLowerCase()) ?? 0) + 1))
      const tag = [...g.tags].reverse().sort((a, b) => uses.get(b.toLowerCase())! - uses.get(a.toLowerCase())!)[0]
      const days = [...new Set(g.events.map((e) => e.day))].sort()
      return {
        tag,
        count: g.events.length,
        days: days.length,
        afterHelp: g.events.filter((e) => helpOf(e) === 'explanation').length,
        lastDay: days[days.length - 1],
      }
    })
    .sort((a, b) => b.count - a.count || b.lastDay.localeCompare(a.lastDay) || a.tag.localeCompare(b.tag))
}

/** What the answers about one skill add up to. `evidence`: every answer about it, in any order. */
export function skillMemory(skill: { id: number; name: string; facets: Facet[] }, evidence: Evidence[], today: string): SkillMemory {
  const state = skillState(skill, evidence, today)
  const sorted = [...evidence].sort((x, y) => x.at.localeCompare(y.at))
  // A grade pending verification is still recorded, but cannot establish a misconception or independent success.
  const recorded = sorted.filter((e) => e.verdict !== 'unclear' && !e.needsReview)
  const answers = recorded.filter(gradeEligibleForEvidence)
  const uncertain = sorted.some((e) => e.verdict !== 'unclear' && !gradeEligibleForEvidence(e))
  const missed = answers.filter((e) => e.verdict === 'incorrect')
  const right = answers.filter((e) => e.verdict === 'correct')
  const last = answers[answers.length - 1] ?? null
  const days = [...new Set(recorded.map((e) => e.day))]

  const all = errorPatterns(answers.filter((e) => e.verdict === 'incorrect' || e.verdict === 'partial'))
  const cameBack = all.some((p) => p.count >= 2)
  // Established: two of the last three answers missed, or a mistake that came back and was just made again. A
  // difficulty the student has since answered their way out of is no longer one.
  const established = state.wrongOfLast3 >= 2 || (cameBack && last?.verdict === 'incorrect')
  const difficulty: EvidenceLevel = established
    ? 'established'
    : last?.verdict === 'incorrect' || last?.verdict === 'partial' || (!answers.length && uncertain)
      ? 'weak'
      : 'none'
  const known: EvidenceLevel = state.state === 'confirmed' || state.state === 'review' ? 'established' : right.length ? 'weak' : 'none'

  const facets = emptyFacets()
  for (const e of answers) {
    if (e.verdict === 'incorrect') facets[e.facet].wrong++
    else if (e.verdict === 'correct' && isIndependentEvidence(e)) facets[e.facet].right++
  }
  const helped = right.filter(receivedAssistance).length
  const alone = right.length - helped
  return {
    skillId: skill.id,
    name: skill.name,
    state: state.state,
    known,
    difficulty,
    answers: recorded.length,
    days: days.length,
    lastDay: recorded[recorded.length - 1]?.day ?? null,
    missed: missed.length,
    missedOfLast3: state.wrongOfLast3,
    errors: established ? all.slice(0, 3) : [],
    facets,
    gap: gapOf(facets),
    help: helped >= 2 && alone === 0 ? 'dependent' : helped ? 'some' : 'none',
    persists: established && missed.some((e) => helpOf(e) === 'explanation'),
  }
}

/**
 * The memory of one student in one course. `skills`: the course's active skills; `evidence`: their answers, each
 * counted for the skill it now belongs to (as learning-data.ts counts them). Answers about any other skill are ignored.
 */
export function studentMemory(input: {
  today: string
  profile: StudentProfile
  skills: { id: number; name: string; facets: Facet[] }[]
  evidence: Evidence[]
}): StudentMemory {
  const bySkill = new Map<number, Evidence[]>()
  for (const e of input.evidence) {
    const list = bySkill.get(e.skillId)
    if (list) list.push(e)
    else bySkill.set(e.skillId, [e])
  }
  const skills = input.skills.map((s) => skillMemory(s, bySkill.get(s.id) ?? [], input.today))
  const ids = new Set(input.skills.map((s) => s.id))
  const recorded = input.evidence.filter((e) => ids.has(e.skillId) && e.verdict !== 'unclear' && !e.needsReview)
  const counted = recorded.filter(gradeEligibleForEvidence)

  const counts = emptyFacets()
  for (const s of skills) for (const f of FACETS) {
    counts[f].right += s.facets[f].right
    counts[f].wrong += s.facets[f].wrong
  }
  const gap = gapOf(counts)
  const right = counted.filter((e) => e.verdict === 'correct')
  const helped = right.filter(receivedAssistance).length
  const help: StudentMemory['help'] = helped >= 3 && helped / right.length >= 2 / 3 ? 'dependent' : helped ? 'some' : 'none'

  const withEvidence = skills.filter((s) => s.answers > 0)
  const difficulties = skills.filter((s) => s.difficulty === 'established')
  const confirmed = skills.filter((s) => s.known === 'established')
  const support: StudentMemory['support'] =
    difficulties.length >= 2 || difficulties.some((s) => s.persists) || help === 'dependent'
      ? 'more'
      : withEvidence.length >= 3 && !difficulties.length && confirmed.length / withEvidence.length >= 0.6
        ? 'less'
        : 'standard'

  return {
    version: STUDENT_MEMORY_VERSION,
    today: input.today,
    profile: input.profile,
    skills,
    answers: recorded.length,
    days: new Set(recorded.map((e) => e.day)).size,
    gap: gap ? { ...gap, counts } : null,
    help,
    support,
  }
}
