// What the tree says in words about a course or a branch: counts of the policy's own states, never a percentage.
// "X of Y skills confirmed" is a share of skills, said as one; the rest are named by their states.

import { knowledgeParts } from '../lesson-progress'
import type { SkillStateName } from '../mastery'
import { countsUnder, leavesUnder, type StateCounts, type TreeStructure } from './structure'

export type Tally = {
  skills: number
  counts: StateCounts
  /** The states present, in the lesson header's order, with their labels ("2 learning", "1 needs practice"). */
  parts: { state: SkillStateName; count: number; label: string }[]
}

export function tallyUnder(structure: TreeStructure, id: string): Tally {
  const counts = countsUnder(structure, id)
  return { skills: leavesUnder(structure, id).length, counts, parts: knowledgeParts(counts) }
}

export const confirmedLine = (t: Pick<Tally, 'skills' | 'counts'>) =>
  `${t.counts.confirmed} of ${t.skills} ${t.skills === 1 ? 'skill' : 'skills'} confirmed`

/**
 * A branch's finish, from its leaves' states: gold when every skill is confirmed (with the patina of a review if one
 * is due), green enamel once there is evidence, limestone before any.
 */
export type Finish = 'gold' | 'patina' | 'enamel' | 'bronze' | 'stone'

export const LEAF_FINISH: Record<SkillStateName, Finish> = {
  confirmed: 'gold',
  review: 'patina',
  learning: 'enamel',
  needs_practice: 'bronze',
  new: 'stone',
}

export function branchFinish(t: Tally): Finish {
  if (!t.skills) return 'stone'
  const c = t.counts
  if (c.confirmed === t.skills) return 'gold'
  if (c.confirmed + c.review === t.skills) return 'patina'
  if (c.new === t.skills) return 'stone'
  return 'enamel'
}

/** The share of a branch's skills that are confirmed, for the ring around its medallion (0 to 1). */
export const confirmedShare = (t: Tally) => (t.skills ? t.counts.confirmed / t.skills : 0)
