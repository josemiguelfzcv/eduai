// A course arranged by what it is about instead of by lecture: areas, the concepts inside each, the skills inside
// each concept. This is the hierarchy the tree is meant to show one day (Course → Topic → Concept → Skill).
//
// Lyceo does not produce such an outline today: no part of it reads a course and names its areas, and nothing in
// the database holds one. This file only turns an outline that someone hands it into the tree's generic structure,
// so the renderer can be tried on that shape. The one outline that exists is written by hand for the development
// gallery (plate-fixtures.ts) and is labelled synthetic wherever it is shown.

import type { AcademicCourse } from './academic'
import { nodeId } from './relations'
import { OTHER_GROUP, type TreeNode, type TreeStructure } from './structure'

export type ThematicOutline = {
  id: string
  label: string
  /** The key of a pictogram for the area's medallion, if the outline's author chose one. */
  icon?: string
  concepts: { id: string; label: string; icon?: string; skills: number[] }[]
}[]

/**
 * Areas as the tree's main branches, concepts as the branches on them, skills as leaves. A skill keeps its own
 * identity and state (the mastery policy's); it says which lectures teach it, as membership only. Skills the outline
 * leaves out gather on a branch apart, so none is lost.
 */
export function thematicStructure(course: AcademicCourse, outline: ThematicOutline): TreeStructure {
  const root = nodeId('course', course.id)
  const node = (n: Pick<TreeNode, 'id' | 'kind' | 'ref' | 'label' | 'caption' | 'parent' | 'growth'> & Partial<TreeNode>): TreeNode => ({
    children: [],
    placement: 'crown',
    state: null,
    alsoIn: [],
    ...n,
  })
  const nodes: Record<string, TreeNode> = {
    [root]: node({ id: root, kind: 'root', ref: { kind: 'course', id: course.id }, label: course.name, caption: course.code, parent: null, growth: 0 }),
  }
  const skills = new Map(course.skills.map((s) => [s.id, s]))
  const lectures = new Set(course.lectures.map((l) => l.id))
  const placed = new Set<number>()
  const addSkill = (id: number, parent: string) => {
    const s = skills.get(id)
    if (!s || placed.has(id)) return
    placed.add(id)
    const leaf = nodeId('skill', id)
    nodes[leaf] = node({
      id: leaf,
      kind: 'leaf',
      ref: { kind: 'skill', id },
      label: s.name,
      caption: null,
      parent,
      growth: nodes[parent].children.length,
      state: s.state,
      alsoIn: s.materialIds.filter((m) => lectures.has(m)).map((m) => nodeId('lecture', m)),
    })
    nodes[parent].children.push(leaf)
  }

  outline.forEach((area, i) => {
    const topic = nodeId('topic', area.id)
    nodes[topic] = node({
      id: topic,
      kind: 'branch',
      ref: { kind: 'topic', id: area.id },
      label: area.label,
      caption: `Area ${i + 1} of ${outline.length}`,
      parent: root,
      growth: i,
      ...(area.icon ? { icon: area.icon } : {}),
    })
    nodes[root].children.push(topic)
    area.concepts.forEach((c, j) => {
      const concept = nodeId('concept', c.id)
      nodes[concept] = node({ id: concept, kind: 'branch', ref: { kind: 'concept', id: c.id }, label: c.label, caption: area.label, parent: topic, growth: j, ...(c.icon ? { icon: c.icon } : {}) })
      nodes[topic].children.push(concept)
      for (const id of c.skills) addSkill(id, concept)
    })
  })

  const left = course.skills.filter((s) => !placed.has(s.id)).sort((a, b) => a.id - b.id)
  if (left.length) {
    nodes[OTHER_GROUP] = node({
      id: OTHER_GROUP,
      kind: 'branch',
      ref: { kind: 'group', id: 'other' },
      label: 'Other ideas',
      caption: 'Not in an area yet',
      parent: root,
      growth: 0,
      placement: 'aside',
    })
    nodes[root].children.push(OTHER_GROUP)
    for (const s of left) addSkill(s.id, OTHER_GROUP)
  }
  return { strategy: 'thematic', root, nodes }
}
