// The Tree of Knowledge reads a course in five separate steps, each in its own file, so that any one of them can be
// replaced without the others noticing:
//
//   academic.ts    the course as Lyceo's records have it: lectures, skills, states, evidence (this file)
//   relations.ts   how those records relate: today only "this material teaches this skill"
//   structure.ts   the hierarchy the tree shows, chosen from the relations (today: lectures as branches)
//   placement.ts   where each part of that hierarchy sits, and the limbs that carry it
//   the renderer   how it looks (app/components/knowledge/), with interaction and motion kept apart
//
// Nothing here is inferred: no skill, relation or state that the records don't already hold.

import type { CourseDetail } from '../academy'
import type { Facet, Help, SkillStateName } from '../mastery'
import type { MaterialRole } from '../views'

export type AcademicLecture = {
  /** The material's id: it never changes, so the branch it grows keeps its identity. */
  id: number
  title: string
  /** Its place among the course's lectures in the student's course order, 1-based. */
  number: number
  status: string
  /** Reading progress of its lesson: sections planned, and sections read. */
  sections: number
  completed: number
  openedAt: string | null
}

export type AcademicMaterial = { id: number; title: string; role: MaterialRole; status: string }

export type SkillEvidence = {
  answers: number
  onOwn: number
  days: number
  uncertain: number
  lastHelp: Help | null
}

export type AcademicSkill = {
  id: number
  name: string
  description: string | null
  /** The mastery policy's state (v1), its label and its own sentence about the evidence. */
  state: SkillStateName
  stateLabel: string
  reason: string
  next: string | null
  /** The materials that teach it, as the skill map recorded them. Empty when unknown. */
  materialIds: number[]
  facets: Facet[]
  /** Facets with an answer that counts as proof under the policy. Null when the course's details didn't say. */
  shownFacets: Facet[] | null
  evidence: SkillEvidence | null
  firstAnswerDay: string | null
  lastAnswerDay: string | null
  confirmedOn: string | null
  reviewDueOn: string | null
}

export type AcademicCourse = {
  id: number
  code: string | null
  name: string
  /** The course's lectures, in the student's course order. */
  lectures: AcademicLecture[]
  /** Every usable material of the course (lectures, assignments, readings, others), in course order. */
  materials: AcademicMaterial[]
  skills: AcademicSkill[]
  /** The details said where each skill is taught (the server's LYCEO_KNOWLEDGE_TREE). */
  memberships: boolean
}

export function academicFromDetail(detail: CourseDetail): AcademicCourse {
  const listed = detail.lectures ?? []
  const materials: AcademicMaterial[] = listed.map((m) => ({ id: m.id, title: m.title, role: m.role, status: m.status }))
  const known = new Set(materials.map((m) => m.id))
  let number = 0
  const lectures: AcademicLecture[] = listed
    .filter((m) => m.role === 'lecture')
    .map((m) => ({
      id: m.id,
      title: m.title,
      number: ++number,
      status: m.status,
      sections: m.sections,
      completed: m.completed,
      openedAt: m.openedAt,
    }))
  const ideas = detail.ideas ?? []
  const skills: AcademicSkill[] = ideas.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.objective,
    state: i.state,
    stateLabel: i.label,
    reason: i.reason,
    next: i.next,
    // A material that isn't listed (still being read, or failed) teaches nothing the tree can show yet.
    materialIds: (i.tree?.materialIds ?? []).filter((id) => known.has(id)),
    facets: i.tree?.facets ?? [],
    shownFacets: i.tree ? i.tree.shownFacets : null,
    evidence: i.tree?.evidence ?? null,
    firstAnswerDay: i.firstAnswerDay ?? null,
    lastAnswerDay: i.lastAnswerDay ?? null,
    confirmedOn: i.confirmedOn ?? null,
    reviewDueOn: i.reviewDueOn ?? null,
  }))
  return {
    id: detail.course.id,
    code: detail.course.code,
    name: detail.course.name,
    lectures,
    materials,
    skills,
    memberships: ideas.length === 0 || ideas.every((i) => !!i.tree),
  }
}

/** A lecture is read once every section of its lesson is; Review Lesson then, Continue Learning before. */
export const lectureRead = (l: Pick<AcademicLecture, 'sections' | 'completed'>) => l.sections > 0 && l.completed >= l.sections
