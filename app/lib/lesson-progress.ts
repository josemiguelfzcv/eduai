import { STATE_LABEL, type SkillStateName } from './mastery'
import type { OutlineSection } from './written-lesson'

// A lesson says "how far" about three different things, and they are not each other:
//
//   reading     where the student is (the unit on screen) and how many units they have gone on from;
//   generation  what Lyceo has written and kept, which under the learning loop is only as far as the student went;
//   knowledge   what the student's answers show about the lecture's skills, in the mastery policy's own states.
//
// A lecture read to its end last week and opened again at its first unit is being read at unit 1, is written whole,
// and knows whatever its Quick Checks showed. One number cannot say the three, and the furthest unit opened (which
// is what the page draws up to, and what "Continue" moves) is none of them: it is where the lesson has got to, not
// where the student is looking.

/** The states in the order progress is drawn everywhere: what is established first, what is untouched last. */
export const KNOWLEDGE_ORDER: SkillStateName[] = ['confirmed', 'learning', 'review', 'needs_practice', 'new']

export type LessonProgress = {
  /** How many units the lesson has. */
  units: number
  reading: {
    /** The unit on screen, counted from 1, and what it is. */
    unit: number
    id: string
    minutes: number
    /** The title of the unit after it, or null on the last one. */
    next: string | null
    /** Units the student has gone on from. */
    read: number
  }
  generation: {
    /** Units written and kept. */
    written: number
  }
  knowledge: {
    /** The lecture's skills, and how many stand in each state. */
    skills: number
    counts: Record<SkillStateName, number>
  }
}

export function lessonProgress(o: {
  outline: readonly Pick<OutlineSection, 'id' | 'title' | 'minutes'>[]
  /** The unit at the reading line, as the page reports it. Before it has (or if it names no unit), `fallback`. */
  readingId: string | null
  /** The furthest unit opened. */
  fallback: string | null
  completed: readonly string[]
  written: ReadonlySet<string>
  skills: readonly { state: SkillStateName }[]
}): LessonProgress | null {
  if (!o.outline.length) return null
  const at = (id: string | null) => (id ? o.outline.findIndex((s) => s.id === id) : -1)
  const index = Math.max(0, at(o.readingId) >= 0 ? at(o.readingId) : at(o.fallback))
  const unit = o.outline[index]
  const counts: Record<SkillStateName, number> = { new: 0, learning: 0, needs_practice: 0, confirmed: 0, review: 0 }
  for (const s of o.skills) counts[s.state] += 1
  return {
    units: o.outline.length,
    reading: {
      unit: index + 1,
      id: unit.id,
      minutes: unit.minutes,
      next: o.outline[index + 1]?.title ?? null,
      read: o.outline.filter((s) => o.completed.includes(s.id)).length,
    },
    generation: { written: o.outline.filter((s) => o.written.has(s.id)).length },
    knowledge: { skills: o.skills.length, counts },
  }
}

/** The skills of a lecture by state, as one says it: "1 confirmed, 2 learning, 3 not checked yet". */
export function knowledgeParts(counts: Record<SkillStateName, number>): { state: SkillStateName; count: number; label: string }[] {
  return KNOWLEDGE_ORDER.filter((s) => counts[s] > 0).map((s) => ({ state: s, count: counts[s], label: STATE_LABEL[s].toLowerCase() }))
}

/**
 * What stands above a unit's title under the learning loop: its place in the lesson and its own length. A lesson
 * kept without a length for its sections says only the place.
 */
export function unitLine(number: number, units: number, minutes: number): string {
  return `Unit ${number} of ${units}${minutes > 0 ? ` · About ${minutes} min` : ''}`
}
