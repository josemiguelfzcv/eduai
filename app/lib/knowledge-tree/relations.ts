// How the parts of a course relate. Today the records hold one kind of relation only: membership, "this material
// teaches this skill" (the skill map's sources), and "this course holds this material". That is all this file
// produces.
//
// The other kinds are named so that a future Knowledge Mapping Engine can hand the tree its findings in the same
// shape (a new lecture that extends a concept, needs another first, reinforces one already taught, or connects two
// parts of the course). None is produced or drawn today, and none may be until something has verified it.

import type { AcademicCourse } from './academic'

export type NodeKind = 'course' | 'lecture' | 'material' | 'skill' | 'group' | 'topic' | 'concept'

export const nodeId = (kind: NodeKind, id: number | string) => `${kind}:${id}`

export type RelationKind = 'contains' | 'prerequisite' | 'extension' | 'related' | 'reinforcement'

export type Relation = {
  from: string
  to: string
  kind: RelationKind
  /** Where it comes from: the course's own records, or (one day) the Knowledge Mapping Engine. */
  origin: 'course-records' | 'knowledge-mapping'
  /** Only a verified relation may ever be drawn as one. Membership in the records is a fact. */
  verified: boolean
}

/** The membership the records hold: the course holds its materials; each material holds the skills it teaches. */
export function academicRelations(course: AcademicCourse): Relation[] {
  const out: Relation[] = []
  const lectureIds = new Set(course.lectures.map((l) => l.id))
  const nodeOf = (materialId: number) => nodeId(lectureIds.has(materialId) ? 'lecture' : 'material', materialId)
  const root = nodeId('course', course.id)
  for (const m of course.materials)
    out.push({ from: root, to: nodeOf(m.id), kind: 'contains', origin: 'course-records', verified: true })
  for (const s of course.skills)
    for (const m of s.materialIds)
      out.push({ from: nodeOf(m), to: nodeId('skill', s.id), kind: 'contains', origin: 'course-records', verified: true })
  return out
}
