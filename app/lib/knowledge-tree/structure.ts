// The hierarchy the tree shows, chosen from the course's relations. The layout and the renderer read only this
// generic shape (a root, branches, leaves), never "course", "lecture" or "skill": another structure — topics found by
// a future Knowledge Mapping Engine, say — can take the place of lectureStructure without either of them changing.

import type { SkillStateName } from '../mastery'
import type { AcademicCourse } from './academic'
import { nodeId, type NodeKind, type Relation } from './relations'

export type TreeNodeKind = 'root' | 'branch' | 'leaf'

export type TreeNode = {
  /** Its identity, from the records (e.g. "lecture:42"): it never changes, so the part it draws keeps its place. */
  id: string
  kind: TreeNodeKind
  /** What it stands for in the records. */
  ref: { kind: NodeKind; id: number | string }
  label: string
  /** A short line about where it stands, e.g. "Lecture 4 of 12". */
  caption: string | null
  parent: string | null
  children: string[]
  /** The order it joined its parent in. Places follow it, so a part keeps its place when others join. */
  growth: number
  /** 'aside': grows apart from the crown, low on the trunk (the ideas no lecture teaches). */
  placement: 'crown' | 'aside'
  /** A leaf's mastery state, the policy's own. */
  state: SkillStateName | null
  /** Other parts that also hold it (membership only: never drawn as a relation). */
  alsoIn: string[]
  /**
   * The key of a pictogram for its medallion, where whoever made the structure knows one. The records hold none, so
   * a course read from them never sets it: its medallions show what kind of part each is, and a lecture's number.
   */
  icon?: string
}

export type TreeStructure = {
  strategy: string
  root: string
  nodes: Record<string, TreeNode>
}

export const OTHER_GROUP = nodeId('group', 'other')

/**
 * Lectures as branches, skills as leaves. A branch grows in the order its lecture was added to the course (its id),
 * so a new lecture always grows a new branch and never moves the ones before it; a skill likewise within its branch.
 * A skill taught by several lectures is one leaf (its identity is the skill's), on the branch of the first lecture
 * that taught it, and says where else it is taught. Skills no lecture teaches (from assignments or readings only,
 * or whose material is gone) gather on one branch of their own, apart from the crown.
 */
export function lectureStructure(course: AcademicCourse, relations: Relation[]): TreeStructure {
  const root = nodeId('course', course.id)
  const nodes: Record<string, TreeNode> = {
    [root]: {
      id: root,
      kind: 'root',
      ref: { kind: 'course', id: course.id },
      label: course.name,
      caption: course.code,
      parent: null,
      children: [],
      growth: 0,
      placement: 'crown',
      state: null,
      alsoIn: [],
    },
  }
  const total = course.lectures.length
  const byAge = [...course.lectures].sort((a, b) => a.id - b.id)
  byAge.forEach((l, i) => {
    const id = nodeId('lecture', l.id)
    nodes[id] = {
      id,
      kind: 'branch',
      ref: { kind: 'lecture', id: l.id },
      label: l.title,
      caption: `Lecture ${l.number} of ${total}`,
      parent: root,
      children: [],
      growth: i,
      placement: 'crown',
      state: null,
      alsoIn: [],
    }
    nodes[root].children.push(id)
  })

  const holders = new Map<string, string[]>()
  for (const r of relations) {
    if (r.kind !== 'contains' || !r.to.startsWith('skill:')) continue
    holders.set(r.to, [...(holders.get(r.to) ?? []), r.from])
  }
  const lectureNum = (id: string) => Number(id.slice('lecture:'.length))
  for (const s of [...course.skills].sort((a, b) => a.id - b.id)) {
    const id = nodeId('skill', s.id)
    const held = [...new Set(holders.get(id) ?? [])]
    const lectures = held.filter((h) => h.startsWith('lecture:') && nodes[h]).sort((a, b) => lectureNum(a) - lectureNum(b))
    let home = lectures[0]
    if (!home) {
      home = OTHER_GROUP
      if (!nodes[home]) {
        nodes[home] = {
          id: home,
          kind: 'branch',
          ref: { kind: 'group', id: 'other' },
          label: 'Other ideas',
          caption: 'Not taught in a lecture',
          parent: root,
          children: [],
          growth: 0,
          placement: 'aside',
          state: null,
          alsoIn: [],
        }
        nodes[root].children.push(home)
      }
    }
    nodes[id] = {
      id,
      kind: 'leaf',
      ref: { kind: 'skill', id: s.id },
      label: s.name,
      caption: null,
      parent: home,
      children: [],
      growth: nodes[home].children.length,
      placement: 'crown',
      state: s.state,
      alsoIn: held.filter((h) => h !== home),
    }
    nodes[home].children.push(id)
  }
  return { strategy: 'lectures', root, nodes }
}

/** The nodes from the root down to `id`, both included. */
export function pathTo(structure: TreeStructure, id: string): string[] {
  const out: string[] = []
  let at: string | null = id
  for (let guard = 0; at && structure.nodes[at] && guard < 64; guard++) {
    out.unshift(at)
    at = structure.nodes[at].parent
  }
  return out
}

/** Every leaf under `id` (itself, if it is one). */
export function leavesUnder(structure: TreeStructure, id: string): string[] {
  const node = structure.nodes[id]
  if (!node) return []
  if (node.kind === 'leaf') return [id]
  return node.children.flatMap((c) => leavesUnder(structure, c))
}

export type StateCounts = Record<SkillStateName, number>

export const emptyCounts = (): StateCounts => ({ new: 0, learning: 0, needs_practice: 0, confirmed: 0, review: 0 })

/** How many leaves under `id` are in each of the policy's states. */
export function countsUnder(structure: TreeStructure, id: string): StateCounts {
  const counts = emptyCounts()
  for (const leaf of leavesUnder(structure, id)) {
    const s = structure.nodes[leaf].state
    if (s) counts[s]++
  }
  return counts
}

/** The branches and leaves the tree shows, in the order they grew (for keyboard order and the list). */
export function inGrowthOrder(structure: TreeStructure, ids: string[]): string[] {
  return [...ids].sort((a, b) => {
    const na = structure.nodes[a]
    const nb = structure.nodes[b]
    if (na.placement !== nb.placement) return na.placement === 'crown' ? -1 : 1
    return na.growth - nb.growth
  })
}
