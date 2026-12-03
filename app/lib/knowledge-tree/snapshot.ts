// What the student saw last time, so the tree can tell what really changed since: a lecture that grew a branch, a
// skill that was confirmed. Celebrations (Block C) play for these and for nothing else: opening the page again shows
// no new achievement, and a first visit celebrates nothing it can't date.
//
// Kept in the browser (localStorage), per student and course: ids and states only, no names. Another browser
// starts as a first visit.

import type { SkillStateName } from '../mastery'
import type { TreeStructure } from './structure'

export type TreeSnapshot = { v: 1; branches: string[]; leaves: Record<string, SkillStateName> }

export function snapshotOf(structure: TreeStructure): TreeSnapshot {
  const branches: string[] = []
  const leaves: Record<string, SkillStateName> = {}
  for (const n of Object.values(structure.nodes)) {
    if (n.kind === 'branch') branches.push(n.id)
    else if (n.kind === 'leaf' && n.state) leaves[n.id] = n.state
  }
  return { v: 1, branches: branches.sort(), leaves }
}

export type TreeChanges = {
  /** Nothing was remembered: nothing is new, nothing is celebrated. */
  firstVisit: boolean
  /** Knowledge Expansion: parts that weren't there last time. */
  newBranches: string[]
  newLeaves: string[]
  /** Knowledge Mastery: skills confirmed since (from not confirmed), and reviews that kept one (review to confirmed). */
  confirmed: string[]
  kept: string[]
  /** Confirmed last time, due for review now: no celebration, only a quieter light. */
  lapsed: string[]
}

export const NO_CHANGES: TreeChanges = { firstVisit: true, newBranches: [], newLeaves: [], confirmed: [], kept: [], lapsed: [] }

export function changesSince(prev: TreeSnapshot | null, next: TreeSnapshot): TreeChanges {
  if (!prev) return NO_CHANGES
  const had = new Set(prev.branches)
  const out: TreeChanges = { firstVisit: false, newBranches: [], newLeaves: [], confirmed: [], kept: [], lapsed: [] }
  out.newBranches = next.branches.filter((b) => !had.has(b))
  for (const [id, state] of Object.entries(next.leaves)) {
    const before = prev.leaves[id]
    if (!before) {
      out.newLeaves.push(id)
      continue
    }
    if (state === 'confirmed' && before === 'review') out.kept.push(id)
    else if (state === 'confirmed' && before !== 'confirmed') out.confirmed.push(id)
    else if (state === 'review' && before === 'confirmed') out.lapsed.push(id)
  }
  for (const list of [out.newLeaves, out.confirmed, out.kept, out.lapsed]) list.sort()
  return out
}

/** Where snapshots are kept: the browser's storage on a real course; nothing (or memory) in the gallery. */
export type SnapshotStore = { read(key: string): string | null; write(key: string, value: string): void }

export const snapshotKey = (scope: string, courseId: number) => `lyceo.tree.seen.${scope}.${courseId}`

export function readSnapshot(store: SnapshotStore | null, key: string): TreeSnapshot | null {
  if (!store) return null
  try {
    const raw = store.read(key)
    if (!raw) return null
    const v = JSON.parse(raw) as TreeSnapshot
    if (v?.v !== 1 || !Array.isArray(v.branches) || typeof v.leaves !== 'object' || v.leaves === null) return null
    return v
  } catch {
    return null
  }
}

export function writeSnapshot(store: SnapshotStore | null, key: string, snap: TreeSnapshot) {
  if (!store) return
  try {
    store.write(key, JSON.stringify(snap))
  } catch {
    // A full or blocked storage only means the next visit starts as a first one.
  }
}

/** The browser's localStorage, when there is one and it can be used. */
export function browserStore(): SnapshotStore | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const s = window.localStorage
    return { read: (k) => s.getItem(k), write: (k, v) => s.setItem(k, v) }
  } catch {
    return null
  }
}
