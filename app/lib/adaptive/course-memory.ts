// Course Memory: what the lectures of one course have already taught, so that a new lecture can be connected to
// them. Pure, and read from what Lyceo already keeps (each lecture's place in the course, the plan of its lesson, how
// far the student read it): no model writes it and nothing new is stored.
//
// It says what was TAUGHT and what was READ, never what is KNOWN: reading a lecture is not knowing it. What a student
// knows comes only from their answers (student-memory.ts), and the two are put side by side, never merged.

import type { FigureType } from '../figures/registry'

export const COURSE_MEMORY_VERSION = 'course-memory-v1' as const

/** Lectures in the order the course gave them: the student's order, then the lecture date, then upload order. */
export function inCourseOrder<T extends { sequence: number | null; lecture_date: string | null; created_at: string }>(rows: T[]) {
  return [...rows].sort(
    (a, b) =>
      (a.sequence ?? 1e9) - (b.sequence ?? 1e9) ||
      (a.lecture_date ?? '9999').localeCompare(b.lecture_date ?? '9999') ||
      a.created_at.localeCompare(b.created_at),
  )
}

/** How far the student read a lecture's lesson. unread: never opened, or it has no lesson yet. */
export type ReadState = 'unread' | 'started' | 'read'

export type TaughtLecture = {
  id: number
  title: string
  /** Its place among the course's lectures, from 1. */
  position: number
  read: ReadState
  /** The skills Lyceo mapped in it. */
  skillIds: number[]
  /** From its lesson's plan; empty when it has no lesson yet (only its title and skills are known then). */
  concepts: { name: string; keyResult: string | null }[]
  notation: { symbol: string; meaning: string }[]
  /** The examples its lesson was planned around: the lecture's own, and the route Lyceo chose for each concept. */
  examples: string[]
  /** The interactive figures its plan gave its concepts. */
  figures: { type: FigureType; concept: string }[]
}

export type CourseMemory = {
  version: typeof COURSE_MEMORY_VERSION
  courseName: string | null
  /** The lecture's place among the course's lectures (from 1), and how many lectures there are. Null: not a lecture. */
  position: number | null
  total: number
  /** The lectures that come before it, in the course's order. Later lectures are never part of its memory. */
  earlier: TaughtLecture[]
}

type PlanLike = {
  concepts?: {
    name: string
    keyResult?: string | null
    approach?: string
    lectureExample?: { example: string } | null
    figure?: { type: FigureType } | null
  }[]
  notation?: { symbol: string; meaning: string }[]
  orientation?: { hook?: string } | null
}

export type LessonLike = {
  outline: { id: string }[]
  plan: PlanLike | null
  completed: string[]
  openedAt: string | null
}

const one = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

export function readState(lesson: LessonLike | null | undefined): ReadState {
  if (!lesson) return 'unread'
  const ids = new Set(lesson.outline.map((s) => s.id))
  const done = new Set(lesson.completed.filter((id) => ids.has(id)))
  if (ids.size && done.size >= ids.size) return 'read'
  return done.size || lesson.openedAt ? 'started' : 'unread'
}

/** What a lecture's lesson taught, from its plan. */
function taught(plan: PlanLike | null): Pick<TaughtLecture, 'concepts' | 'notation' | 'examples' | 'figures'> {
  const concepts = plan?.concepts ?? []
  const examples = [
    one(plan?.orientation?.hook),
    ...concepts.flatMap((c) => [one(c.lectureExample?.example), one(c.approach)]),
  ].filter(Boolean)
  return {
    concepts: concepts.map((c) => ({ name: one(c.name), keyResult: one(c.keyResult) || null })).filter((c) => c.name),
    notation: (plan?.notation ?? []).map((n) => ({ symbol: one(n.symbol), meaning: one(n.meaning) })).filter((n) => n.symbol && n.meaning),
    examples: [...new Set(examples)],
    figures: concepts.flatMap((c) => (c.figure ? [{ type: c.figure.type, concept: one(c.name) }] : [])),
  }
}

/**
 * The memory of a course as one of its lectures sees it. `lectures`: the course's lectures, in any order (assignments
 * and readings are not lectures and are left out by the caller); `lessons`: the lesson of each that has one, by
 * lecture id; `skillsOf`: the skills mapped in each, by lecture id.
 */
export function courseMemory(input: {
  courseName: string | null
  targetId: number
  lectures: { id: number; title: string; sequence: number | null; lecture_date: string | null; created_at: string }[]
  lessons: Map<number, LessonLike>
  skillsOf: Map<number, number[]>
}): CourseMemory {
  const ordered = inCourseOrder(input.lectures)
  const at = ordered.findIndex((l) => l.id === input.targetId)
  const earlier = at < 0 ? [] : ordered.slice(0, at)
  return {
    version: COURSE_MEMORY_VERSION,
    courseName: input.courseName,
    position: at < 0 ? null : at + 1,
    total: ordered.length,
    earlier: earlier.map((l, i) => {
      const lesson = input.lessons.get(l.id) ?? null
      return {
        id: l.id,
        title: one(l.title),
        position: i + 1,
        read: readState(lesson),
        skillIds: [...new Set(input.skillsOf.get(l.id) ?? [])],
        ...taught(lesson?.plan ?? null),
      }
    }),
  }
}

/** The earlier lecture each skill was first taught in, by skill id. A skill of the lecture itself is not in it. */
export function taughtBefore(course: CourseMemory): Map<number, TaughtLecture> {
  const out = new Map<number, TaughtLecture>()
  for (const l of course.earlier) for (const id of l.skillIds) if (!out.has(id)) out.set(id, l)
  return out
}
