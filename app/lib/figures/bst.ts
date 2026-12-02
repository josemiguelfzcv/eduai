import * as z from 'zod/mini'
import { common, fields, listed, numberOr, whole, wholeOr } from './common'
import type { FigureDef } from './types'

// Searching a binary search tree, one comparison at a time. The tree is never drawn from a description: it is built
// here by inserting the specification's keys in order, the search is run here, and the page shows that run. So the
// tree, the highlighted node, the line of code and the list of comparisons can't disagree: they are one computation.

export type BstNode = {
  key: number
  left: number | null
  right: number | null
  parent: number | null
  /** 0 for the root. */
  depth: number
  /** Its place when the keys are read in increasing order, from 0: where it sits from left to right. */
  rank: number
}
/** A tree as a list of nodes, the root first (nodes are in the order their keys were inserted). */
export type Bst = { nodes: BstNode[]; levels: number }

/** The tree that inserting `keys` one after another builds. A key already there is not inserted again. */
export function buildBst(keys: readonly number[]): Bst {
  const nodes: BstNode[] = []
  for (const key of keys) {
    if (!nodes.length) {
      nodes.push({ key, left: null, right: null, parent: null, depth: 0, rank: 0 })
      continue
    }
    let at = 0
    for (;;) {
      const node = nodes[at]
      if (key === node.key) break
      const side = key < node.key ? 'left' : 'right'
      const child = node[side]
      if (child === null) {
        node[side] = nodes.length
        nodes.push({ key, left: null, right: null, parent: at, depth: node.depth + 1, rank: 0 })
        break
      }
      at = child
    }
  }
  const order = nodes.map((_, i) => i).sort((a, b) => nodes[a].key - nodes[b].key)
  order.forEach((index, rank) => (nodes[index].rank = rank))
  return { nodes, levels: nodes.reduce((most, n) => Math.max(most, n.depth + 1), 0) }
}

/**
 * The search as code, one statement to a line. A step of the search says which of these lines decide it, so the
 * page can show the code and the tree doing the same thing.
 */
export const BST_CODE = [
  'node = root',
  'while node is not empty:',
  '    if target == node.key:',
  '        return node',
  '    if target < node.key:',
  '        node = node.left',
  '    else:',
  '        node = node.right',
  'return not found',
] as const

/** The lines of BST_CODE (first and last, counted from 1) that run when the search starts. */
export const BST_START_LINES: readonly [number, number] = [1, 1]
const LINES = { equal: [3, 4], less: [5, 6], greater: [7, 8], empty: [9, 9] } as const

export type BstStep = {
  /** The node being compared with the target; null on the last step of a search that ran off the tree. */
  node: number | null
  /** The node the search came from (for the step that finds the tree empty there). */
  from: number | null
  /** target compared with the node's key. */
  relation: 'equal' | 'less' | 'greater' | 'empty'
  /** Where the search goes next: a node, or null when it ends here or the child it wants is missing. */
  next: number | null
  /** Which side it takes. */
  side: 'left' | 'right' | null
  /** The lines of BST_CODE that decide this step: the first and the last, counted from 1. */
  lines: readonly [number, number]
}
export type BstTrace = {
  steps: BstStep[]
  found: boolean
  /** The nodes compared, in order. */
  path: number[]
  /** For a target that isn't there: the node it would hang from, and on which side. */
  wouldGo: { parent: number; side: 'left' | 'right' } | null
}

/** Every step of searching `tree` for `target`: one per comparison, and a last one when the search runs off the tree. */
export function searchBst(tree: Bst, target: number): BstTrace {
  const steps: BstStep[] = []
  const path: number[] = []
  let at: number | null = tree.nodes.length ? 0 : null
  let from: number | null = null
  let side: 'left' | 'right' | null = null
  while (at !== null) {
    const node: BstNode = tree.nodes[at]
    path.push(at)
    if (target === node.key) {
      steps.push({ node: at, from, relation: 'equal', next: null, side: null, lines: LINES.equal })
      return { steps, found: true, path, wouldGo: null }
    }
    side = target < node.key ? 'left' : 'right'
    const next: number | null = node[side]
    steps.push({ node: at, from, relation: side === 'left' ? 'less' : 'greater', next, side, lines: side === 'left' ? LINES.less : LINES.greater })
    from = at
    at = next
  }
  steps.push({ node: null, from, relation: 'empty', next: null, side: null, lines: LINES.empty })
  return { steps, found: false, path, wouldGo: from !== null && side ? { parent: from, side } : null }
}

/** Every node in the subtree under `root` (itself included). */
export function subtree(tree: Bst, root: number | null): number[] {
  if (root === null) return []
  const out: number[] = []
  const stack = [root]
  while (stack.length) {
    const at = stack.pop()!
    out.push(at)
    const node = tree.nodes[at]
    if (node.left !== null) stack.push(node.left)
    if (node.right !== null) stack.push(node.right)
  }
  return out
}

/**
 * What a node is to the search at a moment of it: the one just compared (or found), the one the search goes to next,
 * one compared earlier, one that can no longer hold the target, or one the search hasn't said anything about yet.
 */
export type BstRole = 'found' | 'current' | 'next' | 'visited' | 'out' | 'open'

/**
 * The search once `step` of its steps have been taken, as the page shows it: what each node is, and which nodes the
 * search has walked to (a node and its parent both walked: the edge between them is on the path).
 */
export function bstRoles(tree: Bst, trace: BstTrace, step: number): { roles: BstRole[]; walked: boolean[] } {
  const roles: BstRole[] = tree.nodes.map(() => 'open')
  const taken = trace.steps.slice(0, Math.max(0, step))
  taken.forEach((s, i) => {
    if (s.node === null) return
    const node = tree.nodes[s.node]
    // The side not taken can't hold the target, and once the target is found neither side matters: ruled out for good.
    const ruledOut = s.relation === 'less' ? [node.right] : s.relation === 'greater' ? [node.left] : [node.left, node.right]
    for (const root of ruledOut) for (const n of subtree(tree, root)) roles[n] = 'out'
    roles[s.node] = i < taken.length - 1 ? 'visited' : s.relation === 'equal' ? 'found' : 'current'
  })
  const over = step >= trace.steps.length
  const coming = taken.length ? taken[taken.length - 1].next : tree.nodes.length ? 0 : null
  if (coming !== null && !over && roles[coming] === 'open') roles[coming] = 'next'
  const reached = new Set(trace.path.slice(0, step + 1))
  return { roles, walked: tree.nodes.map((_, i) => reached.has(i)) }
}

const KEY_LIMIT = 999
const MAX_KEYS = 15
/** The most levels a tree may have and still be drawn legibly; a chain of more keys than this is refused. */
export const MAX_LEVELS = 8

const key = whole(-KEY_LIMIT, KEY_LIMIT)

export const bstSchema = z.strictObject({
  type: z.literal('bst_search'),
  ...common,
  /** The keys, in the order they are inserted; that order decides the tree's shape. */
  keys: z.array(key).check(z.minLength(1), z.maxLength(MAX_KEYS)),
  /** The value searched for when the figure opens. It may be one that isn't in the tree. */
  target: key,
  /** The same keys inserted in another order: a second tree to compare with the first (balanced against lopsided). */
  compare: z.optional(z.array(key).check(z.minLength(1), z.maxLength(MAX_KEYS))),
  /** What the student may change: the value searched for, and which insertion order is shown. Stepping is always there. */
  controls: z.array(z.enum(['target', 'order'])).check(z.maxLength(2)),
})
export type BstSpec = z.infer<typeof bstSchema>
/** order: 0 for `keys`, 1 for `compare`. step: how many steps of the search have been taken, from 0. */
export type BstState = { order: number; target: number; step: number }

const can = (spec: BstSpec, control: BstSpec['controls'][number]) => spec.controls.includes(control)

/** The keys of the insertion order a state shows. */
export const bstKeys = (spec: BstSpec, order: number) => (order === 1 && spec.compare ? spec.compare : spec.keys)

/** The tree and the search a state shows. */
export function bstRun(spec: BstSpec, state: BstState) {
  const tree = buildBst(bstKeys(spec, state.order))
  return { tree, trace: searchBst(tree, state.target) }
}

/** The most levels either insertion order builds: the room the drawing needs, whichever is shown. */
export function bstLevels(spec: BstSpec): number {
  return Math.max(buildBst(spec.keys).levels, spec.compare ? buildBst(spec.compare).levels : 0)
}

function initial(spec: BstSpec): BstState {
  return { order: 0, target: spec.target, step: 0 }
}

function clamp(spec: BstSpec, state: unknown): BstState {
  const given = fields(state)
  const order = can(spec, 'order') && spec.compare ? wholeOr(given.order, 0, 1, 0) : 0
  const target = can(spec, 'target') ? wholeOr(given.target, -KEY_LIMIT, KEY_LIMIT, spec.target) : spec.target
  const steps = searchBst(buildBst(bstKeys(spec, order)), target).steps.length
  // A step past either end is brought to that end.
  return { order, target, step: Math.min(steps, Math.max(0, Math.trunc(numberOr(given.step, 0)))) }
}

const RELATION = { equal: 'equal to', less: 'smaller than', greater: 'larger than' } as const

/** One step in words: "60 is larger than 50, so it goes right, to 70". */
export function stepWords(tree: Bst, target: number, step: BstStep): string {
  if (step.relation === 'empty' || step.node === null) {
    const last = step.from === null ? null : tree.nodes[step.from].key
    return last === null ? `the tree is empty, so ${target} is not in it` : `there is nothing on that side of ${last}, so ${target} is not in the tree`
  }
  const k = tree.nodes[step.node].key
  if (step.relation === 'equal') return `${target} is equal to ${k}: found`
  const there = step.next === null ? `where there is nothing` : `to ${tree.nodes[step.next].key}`
  return `${target} is ${RELATION[step.relation]} ${k}, so it goes ${step.side}, ${there}`
}

function describe(spec: BstSpec, state: BstState): string {
  const { tree, trace } = bstRun(spec, state)
  const keys = bstKeys(spec, state.order)
  const sorted = [...tree.nodes].sort((a, b) => a.rank - b.rank).map((n) => n.key)
  const parts = [
    `A binary search tree holding ${listed(sorted)}, built by inserting ${listed(keys)} in that order. Its root is ${tree.nodes[0].key} and it has ${tree.levels} level${tree.levels === 1 ? '' : 's'}.`,
  ]
  if (spec.compare) parts.push(state.order === 1 ? 'This is the second of the two insertion orders the figure offers.' : 'The figure also offers a second insertion order of the same keys.')
  const total = trace.steps.length
  const done = trace.steps.slice(0, state.step)
  if (!done.length) parts.push(`The search for ${state.target} has not started: it will begin at the root.`)
  else {
    parts.push(`Searching for ${state.target}, step ${state.step} of ${total}: ${done.map((s) => stepWords(tree, state.target, s)).join('; ')}.`)
    if (state.step < total) {
      const next = trace.steps[state.step]
      parts.push(next.node === null ? 'Next it finds nothing there.' : `Next it compares ${state.target} with ${tree.nodes[next.node].key}.`)
    } else parts.push(`The search is over after ${trace.path.length} comparison${trace.path.length === 1 ? '' : 's'}: ${state.target} was ${trace.found ? 'found' : 'not found'}.`)
  }
  return parts.join(' ')
}

export const bstSearch: FigureDef<BstSpec, BstState> = {
  type: 'bst_search',
  schema: bstSchema,
  check(spec) {
    if (new Set(spec.keys).size !== spec.keys.length) return 'keys: the same key twice (a binary search tree holds each key once)'
    if (spec.compare) {
      const same = spec.compare.length === spec.keys.length && [...spec.compare].sort((a, b) => a - b).join() === [...spec.keys].sort((a, b) => a - b).join()
      if (!same) return 'compare: it must hold exactly the keys of "keys", in another order'
      if (spec.compare.join() === spec.keys.join()) return 'compare: it is the same order as "keys", so there is nothing to compare'
    }
    if (new Set(spec.controls).size !== spec.controls.length) return 'controls: the same control twice'
    if (can(spec, 'order') && !spec.compare) return 'controls: "order" needs a second insertion order in "compare"'
    const levels = bstLevels(spec)
    if (levels > MAX_LEVELS) return `the tree would have ${levels} levels, and a figure draws at most ${MAX_LEVELS}: use fewer keys, or an order that builds a shorter tree`
    return null
  },
  initial,
  clamp,
  describe,
  facts(spec) {
    const { tree, trace } = bstRun(spec, initial(spec))
    return [
      { name: 'root', value: tree.nodes[0].key },
      { name: 'number of keys', value: tree.nodes.length },
      { name: 'levels', value: tree.levels },
      { name: 'value searched for', value: spec.target },
      { name: 'comparisons to finish the search', value: trace.path.length },
      ...(spec.compare ? [{ name: 'levels with the second insertion order', value: buildBst(spec.compare).levels }] : []),
    ]
  },
  when: 'searching a binary search tree: the student steps through a search one comparison at a time beside its code, searches for other values, and switches between two orders of insertion (a balanced tree against a lopsided one) to see the number of comparisons change',
  guide: `bst_search: a binary search tree built from its keys, and a search run one comparison at a time beside the code.
{"type":"bst_search","v":1,"title":"...","goal":"...","look":"...","keys":[50,30,70,20,40,60,80],"target":60,"compare":[20,30,40,50,60,70,80],"controls":["target","order"]}
- keys: 1 to ${MAX_KEYS} different whole numbers, in the order they are inserted. That order decides the tree: never describe the tree's shape, the figure builds it.
- target: the value searched for when the figure opens; it may be one that is not in the tree.
- compare (optional): the same keys in another insertion order, to set a lopsided tree against a balanced one. No tree may have more than ${MAX_LEVELS} levels.
- controls: "target" lets the student search for another value, "order" lets them switch between the two insertion orders; [] for neither. Stepping through the search is always there.
- The figure runs the search and counts the comparisons: never write the path or the counts into the specification.`,
}
